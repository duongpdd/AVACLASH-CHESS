// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { ChessEscrow } from "../src/ChessEscrow.sol";
import { TournamentPrizePool as Pool } from "../src/TournamentPrizePool.sol";

contract TournamentPrizePoolTest is Test {
    Pool pool;
    address reviewer = address(20);
    address sponsor = address(21);
    address sponsorB = address(22);
    uint256 relayKey = 0x5afe;
    bytes32 evidence = keccak256("reviewed replay");

    function setUp() public {
        vm.chainId(31337);
        pool = new Pool(vm.addr(relayKey));
        vm.deal(sponsor, 10 ether);
        vm.deal(sponsorB, 10 ether);
    }

    function prizeSplit(uint16 first, uint16 second, uint16 third) internal pure returns (uint16[] memory bps) {
        bps = new uint16[](third != 0 ? 3 : second != 0 ? 2 : 1);
        bps[0] = first;
        if (second != 0) bps[1] = second;
        if (third != 0) bps[2] = third;
    }

    function create(uint8 seats, uint16[] memory bps, string memory venue) internal returns (uint256) {
        return pool.createTournament(
            "Campus Cup",
            "5+0 round robin",
            seats,
            reviewer,
            uint64(block.timestamp + 1 days),
            uint64(block.timestamp + 3 days),
            1 hours,
            bps,
            venue
        );
    }

    function setupTournament(uint8 seats, uint256 funding) internal returns (uint256) {
        uint16[] memory bps = seats == 2 ? prizeSplit(7000, 3000, 0) : prizeSplit(6000, 3000, 1000);
        return setupTournament(seats, funding, bps, "");
    }

    function setupTournament(uint8 seats, uint256 funding, uint16[] memory bps, string memory venue)
        internal
        returns (uint256 id)
    {
        id = create(seats, bps, venue);
        vm.prank(sponsor);
        pool.fund{ value: funding }(id);
        for (uint256 i; i < seats; i++) {
            vm.prank(address(uint160(100 + i)));
            pool.register(id);
        }
        pool.start(id);
    }

    function testEightPlayersTwentyEightMatchesAndRewards() public {
        uint256 id = setupTournament(8, 1 ether);
        uint256[] memory matches = pool.getMatches(id);
        assertEq(matches.length, 28);
        for (uint256 i; i < matches.length; i++) {
            Pool.MatchResult memory r;
            (r.tournamentId,,,,,) = pool.results(matches[i]);
            assertEq(r.tournamentId, id);
            // Lower seed wins each pairing; color alternates to balance the board.
            uint8 outcome = pool.getRoom(matches[i]).creatorIsWhite ? 0 : 1;
            vm.prank(reviewer);
            pool.review(matches[i], outcome, evidence);
        }
        vm.warp(pool.getTournament(id).reviewUntil);
        pool.finalize(id);
        assertEq(pool.awards(id, address(100)), 0.6 ether);
        assertEq(pool.awards(id, address(101)), 0.3 ether);
        assertEq(pool.awards(id, address(102)), 0.1 ether);
        for (uint160 i = 100; i < 103; i++) {
            vm.prank(address(i));
            pool.claim(id);
        }
        assertEq(address(pool).balance, 0);
        vm.prank(address(100));
        vm.expectRevert(Pool.NotReady.selector);
        pool.claim(id);
    }

    function testRelayReportCannotPayBeforeAppealIsResolved() public {
        uint256 id = setupTournament(2, 1 ether);
        Pool.Result memory r = Pool.Result(0, address(100), 0, 1, 4, evidence, 1, block.timestamp + 60);
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("AvaClashChess"),
                keccak256("2"),
                block.chainid,
                address(pool)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                pool.RESULT_TYPEHASH(),
                r.matchId,
                r.winner,
                r.outcome,
                r.reason,
                r.moveCount,
                r.movesHash,
                r.nonce,
                r.deadline
            )
        );
        (uint8 v, bytes32 a, bytes32 b) = vm.sign(relayKey, keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
        pool.reportResult(r, abi.encodePacked(a, b, v));
        vm.expectRevert(Pool.Unauthorized.selector);
        pool.review(0, 0, evidence);
        vm.prank(reviewer);
        pool.review(0, 0, evidence);
        vm.prank(address(101));
        pool.appeal(0, evidence);
        vm.warp(pool.getTournament(id).reviewUntil);
        vm.expectRevert(Pool.NotReady.selector);
        pool.finalize(id);
        vm.prank(reviewer);
        pool.resolveAppeal(0, address(101), 2, evidence);
        vm.expectRevert(Pool.NotReady.selector);
        pool.finalize(id);
        vm.warp(pool.getTournament(id).reviewUntil);
        pool.finalize(id);
        assertEq(pool.awards(id, address(100)), 0.5 ether);
        assertEq(pool.awards(id, address(101)), 0.5 ether);
    }

    function testCancellationCannotBeUnilateralOncePlayStarts() public {
        uint256 id = setupTournament(2, 1 ether);
        pool.requestCancellation(id);
        vm.prank(sponsor);
        vm.expectRevert(Pool.WrongPhase.selector);
        pool.refund(id);
        vm.expectRevert(Pool.Unauthorized.selector);
        pool.approveCancellation(id);
        vm.prank(reviewer);
        pool.approveCancellation(id);
        uint256 balance = sponsor.balance;
        vm.prank(sponsor);
        pool.refund(id);
        assertEq(sponsor.balance, balance + 1 ether);
        vm.prank(sponsor);
        vm.expectRevert(Pool.NotReady.selector);
        pool.refund(id);
    }

    function testPrizeContributionsCannotBeRequiredFromEntrants() public {
        uint256 id = create(2, prizeSplit(7000, 3000, 0), "");
        vm.prank(address(100));
        vm.expectRevert(Pool.NotReady.selector);
        pool.register(id);
        vm.prank(sponsor);
        pool.fund{ value: 1 ether }(id);
        vm.prank(sponsor);
        vm.expectRevert(Pool.InvalidInput.selector);
        pool.register(id);
        vm.prank(address(100));
        pool.register(id);
        vm.deal(address(100), 1 ether);
        vm.prank(address(100));
        vm.expectRevert(Pool.InvalidInput.selector);
        pool.fund{ value: 1 ether }(id);
        assertEq(address(pool).balance, 1 ether);
    }

    function testExpiredPayoutRefundsOnlyUnpaidRemainderProRata() public {
        uint256 id = create(2, prizeSplit(7000, 3000, 0), "");
        vm.prank(sponsor);
        pool.fund{ value: 3 ether }(id);
        vm.prank(sponsorB);
        pool.fund{ value: 1 ether }(id);
        vm.prank(address(100));
        pool.register(id);
        vm.prank(address(101));
        pool.register(id);
        pool.start(id);
        vm.prank(reviewer);
        pool.review(0, 0, evidence);
        vm.warp(pool.getTournament(id).reviewUntil);
        pool.finalize(id);
        vm.prank(address(100));
        pool.claim(id);
        vm.warp(pool.getTournament(id).claimUntil);
        vm.prank(address(101));
        vm.expectRevert(Pool.NotReady.selector);
        pool.claim(id);
        uint256 a = sponsor.balance;
        uint256 b = sponsorB.balance;
        vm.prank(sponsor);
        pool.refund(id);
        vm.prank(sponsorB);
        pool.refund(id);
        assertEq(sponsor.balance - a, 0.9 ether);
        assertEq(sponsorB.balance - b, 0.3 ether);
        assertEq(address(pool).balance, 0);
    }

    function testWinnerTakesAll() public {
        uint256 id = setupTournament(2, 1 ether, prizeSplit(10000, 0, 0), "");
        vm.prank(reviewer);
        pool.review(0, 0, evidence);
        vm.warp(pool.getTournament(id).reviewUntil);
        pool.finalize(id);
        assertEq(pool.awards(id, address(100)), 1 ether);
        assertEq(pool.awards(id, address(101)), 0);
        vm.prank(address(101));
        vm.expectRevert(Pool.NotReady.selector);
        pool.claim(id);
        vm.prank(address(100));
        pool.claim(id);
        assertEq(address(pool).balance, 0);
    }

    function testTiedPlayersShareCustomPrizes() public {
        uint256 id = setupTournament(4, 1 ether, prizeSplit(5000, 3000, 2000), "");
        uint256[] memory matches = pool.getMatches(id);
        for (uint256 i; i < matches.length; i++) {
            // Seat 0 wins its three games; the other three players draw each other.
            uint8 outcome = i > 2 ? 2 : pool.getRoom(matches[i]).creatorIsWhite ? 0 : 1;
            vm.prank(reviewer);
            pool.review(matches[i], outcome, evidence);
        }
        vm.warp(pool.getTournament(id).reviewUntil);
        pool.finalize(id);
        assertEq(pool.awards(id, address(100)), 0.5 ether);
        for (uint160 i = 101; i < 104; i++) {
            assertEq(pool.awards(id, address(i)), uint256(0.5 ether) / 3);
        }
    }

    function testRejectsInvalidPrizeSplits() public {
        uint16[][] memory invalid = new uint16[][](6);
        invalid[0] = new uint16[](0);
        invalid[1] = prizeSplit(9999, 0, 0);
        invalid[2] = prizeSplit(7000, 3001, 0);
        invalid[3] = prizeSplit(3000, 7000, 0);
        invalid[4] = new uint16[](2);
        invalid[4][0] = 10000;
        invalid[5] = prizeSplit(6000, 3000, 1000); // Three paid ranks for two players.
        for (uint256 i; i < invalid.length; i++) {
            vm.expectRevert(Pool.InvalidInput.selector);
            create(2, invalid[i], "");
        }
        assertEq(pool.nextTournamentId(), 0);
    }

    function testOnSiteResultsComeFromTheReviewerNotTheRelay() public {
        uint256 online = setupTournament(2, 1 ether);
        uint256 id = setupTournament(2, 1 ether, prizeSplit(10000, 0, 0), "D8-201, HUST");
        (uint16[] memory bps, string memory venue) = pool.getFormat(id);
        assertEq(bps.length, 1);
        assertEq(bps[0], 10000);
        assertEq(venue, "D8-201, HUST");
        // The relay only opens and signs rooms that are Active.
        assertTrue(pool.getRoom(pool.getMatches(online)[0]).status == ChessEscrow.RoomStatus.Active);
        uint256 room = pool.getMatches(id)[0];
        assertTrue(pool.getRoom(room).status == ChessEscrow.RoomStatus.Cancelled);
        vm.prank(reviewer);
        pool.review(room, 1, evidence);
        vm.warp(pool.getTournament(id).reviewUntil);
        pool.finalize(id);
        assertEq(pool.awards(id, address(101)), 1 ether);
    }

    /// @dev Approves seat 0 as winner as late as allowed; seat 1 then appeals at the last moment.
    function lateAppeal() internal returns (uint256 id, uint64 deadline) {
        id = setupTournament(2, 1 ether, prizeSplit(10000, 0, 0), "D8-201, HUST");
        deadline = pool.getTournament(id).completionDeadline;
        vm.warp(deadline - 1 hours - 1);
        vm.prank(reviewer);
        pool.review(0, 0, evidence);
        vm.warp(pool.getTournament(id).reviewUntil - 1);
        vm.prank(address(101));
        pool.appeal(0, evidence);
    }

    function testUnresolvedAppealCannotCancelPrizes() public {
        (uint256 id, uint64 deadline) = lateAppeal();
        vm.warp(deadline - 1);
        vm.expectRevert(Pool.NotReady.selector);
        pool.finalize(id);
        vm.warp(deadline);
        vm.expectRevert(Pool.NotReady.selector);
        pool.cancelExpired(id);
        pool.finalize(id);
        assertEq(pool.awards(id, address(100)), 1 ether);
        assertEq(pool.awards(id, address(101)), 0);
    }

    function testLateAppealCanStillBeResolved() public {
        (uint256 id, uint64 deadline) = lateAppeal();
        vm.prank(reviewer);
        pool.resolveAppeal(0, address(101), 1, evidence);
        assertEq(uint256(pool.getTournament(id).reviewUntil), uint256(deadline));
        vm.expectRevert(Pool.NotReady.selector);
        pool.finalize(id);
        vm.warp(deadline);
        pool.finalize(id);
        assertEq(pool.awards(id, address(101)), 1 ether);
    }

    function testUnapprovedMatchesStillExpire() public {
        uint256 id = setupTournament(4, 1 ether);
        vm.prank(reviewer);
        pool.review(0, 0, evidence);
        vm.warp(pool.getTournament(id).completionDeadline);
        vm.expectRevert(Pool.NotReady.selector);
        pool.finalize(id);
        pool.cancelExpired(id);
        assertTrue(pool.getTournament(id).phase == Pool.Phase.Cancelled);
    }

    function testRejectsOversizedVenue() public {
        create(2, prizeSplit(10000, 0, 0), string(new bytes(200)));
        vm.expectRevert(Pool.InvalidInput.selector);
        create(2, prizeSplit(10000, 0, 0), string(new bytes(201)));
    }
}
