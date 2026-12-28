"use client";

import type { UiText } from "@/i18n/ui-copy";
import { useUiCopy } from "@/i18n/use-ui-copy";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale } from "next-intl";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { useAccount, useReadContract } from "wagmi";
import { isAddress, isAddressEqual, parseEventLogs, type Address } from "viem";
import { TOURNAMENT_ABI } from "@avaclash/shared";
import { CHAIN_ID, TOURNAMENT_ADDRESS } from "@/config/env";
import type { TournamentTx } from "@/hooks/use-tournament-tx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardCustom } from "@/components/ui/card-custom";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { FieldError } from "@/components/status/field-error";
import { formatBps, isPrizeSplit } from "@/utils/prize-split";

const formatOptions = [
  {
    value: "onsite",
    label: "messagePlayedOnSite",
    detail: "messageOnSiteSuits",
  },
  {
    value: "online",
    label: "messagePlayedOnline",
    detail: "messageOnlineSuits",
  },
] as const;
const capacityOptions = [2, 3, 4, 5, 6, 7, 8].map((value) => ({
  value: String(value),
  label: String(value),
}));
// NaN is what an empty number input reads as.
const emptyPrize = { percent: NaN };
const toBps = (prizes: { percent: number }[]) =>
  prizes.map(({ percent }) => Math.round(percent * 100));
const timeFields = [
  { name: "registrationHours", label: "messageRegistrationHours", max: 720 },
  { name: "durationDays", label: "messageCompletionDays", max: 60 },
  { name: "reviewHours", label: "messageAppealsHours", max: 168 },
] as const;
const byteLength = (value: string) => new TextEncoder().encode(value).length;
const sameWallet = (value: string, wallet?: Address) =>
  !!wallet && isAddress(value) && isAddressEqual(value, wallet);

function tournamentSchema(
  uiText: UiText,
  organizer?: Address,
  relaySigner?: Address,
) {
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(1, uiText("messageEnterATournamentName"))
        .max(90)
        .refine(
          (value) => byteLength(value) <= 120,
          uiText("messageTheNameExceeds120Bytes"),
        ),
      reviewer: z
        .string()
        .trim()
        .refine(
          (value) => isAddress(value),
          uiText("messageEnterAValidEvmWalletAddress"),
        )
        .refine(
          (value) => !sameWallet(value, organizer),
          uiText("messageRefereeMustDifferFromOrganizer"),
        )
        .refine(
          (value) => !sameWallet(value, relaySigner),
          uiText("messageRefereeCannotBeRelay"),
        ),
      rules: z
        .string()
        .trim()
        .min(1, uiText("messageEnterTheTournamentRules"))
        .max(2000)
        .refine(
          (value) => byteLength(value) <= 3000,
          uiText("messageTheRulesExceed3000Bytes"),
        ),
      format: z.enum(["online", "onsite"]),
      venue: z.string().trim(),
      // After a failed submit the form shows the split error live.
      prizes: z
        .array(z.object({ percent: z.number() }))
        .refine((prizes) => isPrizeSplit(toBps(prizes))),
      capacity: z.enum(["2", "3", "4", "5", "6", "7", "8"]),
      registrationHours: z
        .number(uiText("messageEnterTheNumberOfRegistrationHours"))
        .int()
        .min(1)
        .max(720),
      durationDays: z
        .number(uiText("messageEnterTheNumberOfDaysTo"))
        .int()
        .min(1)
        .max(60),
      reviewHours: z
        .number(uiText("messageEnterTheNumberOfHoursFor"))
        .int()
        .min(1)
        .max(168),
    })
    .refine(
      ({ durationDays, registrationHours, reviewHours }) =>
        durationDays * 24 > registrationHours + reviewHours,
      {
        path: ["durationDays"],
        message: uiText("messageCompletionTimeMustExceedRegistrationTime"),
      },
    )
    .refine(
      ({ format, venue }) =>
        format === "online" || (venue !== "" && byteLength(venue) <= 200),
      { path: ["venue"], message: uiText("messageEnterTheVenue") },
    );
}

export default function CreateTournament({
  tx,
  now,
  onCreated,
}: {
  tx: TournamentTx;
  now: bigint;
  onCreated: (id: bigint) => void;
}) {
  const uiText = useUiCopy();
  const locale = useLocale();
  const { address } = useAccount();
  const { data: relaySigner } = useReadContract({
    abi: TOURNAMENT_ABI,
    address: TOURNAMENT_ADDRESS,
    chainId: CHAIN_ID,
    functionName: "relaySigner",
  });
  const schema = tournamentSchema(uiText, address, relaySigner);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitted, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      format: "onsite",
      venue: "",
      prizes: [emptyPrize],
      capacity: "8",
      registrationHours: 24,
      durationDays: 7,
      reviewHours: 24,
    },
  });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "prizes",
  });
  const onSite = useWatch({ control, name: "format" }) === "onsite";
  const seats = Number(useWatch({ control, name: "capacity" }));
  const split = toBps(useWatch({ control, name: "prizes" }));
  const total = split.reduce((sum, share) => sum + (share || 0), 0);
  const splitInvalid = isSubmitted && !isPrizeSplit(split);

  const create = handleSubmit(
    async ({
      title,
      rules,
      reviewer,
      format,
      venue,
      prizes,
      registrationHours,
      durationDays,
      reviewHours,
      capacity,
    }) => {
      const receipt = await tx.send({
        functionName: "createTournament",
        args: [
          title,
          rules,
          Number(capacity),
          reviewer,
          now + BigInt(registrationHours * 3600),
          now + BigInt(durationDays * 86400),
          BigInt(reviewHours * 3600),
          toBps(prizes),
          format === "onsite" ? venue : "",
        ],
      });
      const created =
        receipt &&
        parseEventLogs({
          abi: TOURNAMENT_ABI,
          eventName: "TournamentCreated",
          logs: receipt.logs,
        })[0];
      if (created) onCreated(created.args.id);
    },
  );

  return (
    <CardCustom>
      <h2 className="text-description">
        {uiText("messageCreateATournamentForOrganizers")}
      </h2>
      <form
        className="mt-4 grid gap-4 md:max-w-2xl"
        noValidate
        onSubmit={create}
      >
        <fieldset className="grid gap-2">
          <legend className="text-label mb-2">
            {uiText("messageEventFormat")}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {formatOptions.map(({ value, label, detail }) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-4 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary"
              >
                <input
                  type="radio"
                  value={value}
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                  {...register("format")}
                />
                <span className="grid gap-1">
                  <span className="text-label">{uiText(label)}</span>
                  <span className="text-description">{uiText(detail)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {onSite && (
          <label className="text-label">
            {uiText("messageVenue")}
            <Input
              maxLength={120}
              aria-invalid={!!errors.venue}
              {...register("venue")}
            />
            <FieldError message={errors.venue?.message} />
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-label">
            {uiText("messageTournamentName")}
            <Input
              maxLength={90}
              placeholder="AvaClash Campus Cup"
              aria-invalid={!!errors.title}
              {...register("title")}
            />
            <FieldError message={errors.title?.message} />
          </label>
          <label className="text-label">
            {uiText("messageRefereeWallet")}
            <Input
              placeholder="0x…"
              aria-invalid={!!errors.reviewer}
              {...register("reviewer")}
            />
            <small className="text-description">
              {uiText("messageUseAWalletDistinctFromThose")}
            </small>
            <FieldError message={errors.reviewer?.message} />
          </label>
        </div>
        <label className="text-label">
          {uiText("messagePublicRules")}
          <textarea
            className="form-input"
            rows={4}
            maxLength={2000}
            aria-invalid={!!errors.rules}
            placeholder={uiText(
              onSite
                ? "messageTimeControlRoundTimesAndLateArrivals"
                : "messageDisconnectionPolicyFairPlayAndA",
            )}
            {...register("rules")}
          />
          <FieldError message={errors.rules?.message} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="text-label">
            <label htmlFor="cup-capacity">
              {uiText("messageNumberOfPlayers")}
            </label>
            <Controller
              control={control}
              name="capacity"
              render={({ field, fieldState }) => (
                <>
                  <DropdownSelect
                    id="cup-capacity"
                    ref={field.ref}
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      // Every paid place needs a player to win it.
                      remove(
                        fields
                          .map((_, i) => i)
                          .filter((i) => i >= Number(value)),
                      );
                    }}
                    onBlur={field.onBlur}
                    options={capacityOptions}
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError message={fieldState.error?.message} />
                </>
              )}
            />
          </div>
          {timeFields.map(({ name, label, max }) => (
            <label className="text-label" key={name}>
              {uiText(label)}
              <Input
                type="number"
                min={1}
                max={max}
                aria-invalid={!!errors[name]}
                {...register(name, { valueAsNumber: true })}
              />
              <FieldError message={errors[name]?.message} />
            </label>
          ))}
        </div>
        <fieldset className="grid gap-3">
          <legend className="text-label">{uiText("messagePrizeSplit")}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {fields.map((field, index) => (
              <label className="text-label" key={field.id}>
                {uiText("messagePlacePercent", { p0: index + 1 })}
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  aria-invalid={splitInvalid}
                  {...register(`prizes.${index}.percent`, {
                    valueAsNumber: true,
                  })}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={fields.length >= seats}
              onClick={() => append(emptyPrize)}
            >
              {uiText("messageAddPlace")}
            </Button>
            <Button
              disabled={fields.length < 2}
              onClick={() => remove(fields.length - 1)}
            >
              {uiText("messageRemovePlace")}
            </Button>
            <span className="text-description">
              {uiText("messagePrizeTotal", { p0: formatBps(total, locale) })}
            </span>
          </div>
          {splitInvalid ? (
            <FieldError message={uiText("messagePrizeSplitRule")} />
          ) : (
            <p className="text-description">
              {uiText("messagePrizeSplitRule")}
            </p>
          )}
        </fieldset>
        <p className="text-description">
          {uiText(
            onSite ? "messageOnSiteRoundRobin" : "message50RoundRobinAWin",
          )}{" "}
          {uiText("messageTiedPlayersShareTheAffectedPrizes")}{" "}
          {uiText("messageClaimWithin30Days")}
        </p>
        <Button
          type="submit"
          tone="primary"
          className="w-fit"
          disabled={tx.busy || isSubmitting}
        >
          {uiText("messageCreateTournament")}
        </Button>
      </form>
    </CardCustom>
  );
}
