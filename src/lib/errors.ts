export const GENERIC_ERROR = "Something went wrong. Please try again.";

/** Code-to-copy map. Codes match the `message` of RPC errors (P0001). */
export const ERROR_COPY = {
  not_allowed: "You don't have permission to do that.",
  not_found: "We couldn't find that.",
  profile_exists: "A profile for that email already exists.",
  cannot_change_own_role: "You can't change your own role.",
  cannot_deactivate_self: "You can't deactivate your own account.",
  invalid_credentials: "Invalid email or password.",
  type_uncapped: "Allowances apply to capped leave types only.",
  demo_must_be_employee: "Demo accounts must have the employee role.",
  invalid_range: "The end date is before the start date.",
  spans_years: "A request can't span two leave years. Split it at 31 December.",
  no_working_days: "Those dates have no working days.",
  overlap: "You already have leave booked on some of those dates.",
  type_inactive: "That leave type is no longer available.",
  note_too_long: "Keep the note to 500 characters or fewer.",
  invalid_outcome: "A request can only be approved or declined.",
  own_request: "You can't approve or decline your own request.",
  already_decided: "Someone has already decided that request.",
  account_not_active: "Your Away account isn't active, so you can't connect an app. Ask an admin to reactivate it.",
  authorization_invalid: "This connection request has expired or isn't valid. Go back to the app and start again.",
  confirmation_required: "Run the preview first and show the result to the person. Then confirm with the token it gave.",
  region_unsupported: "That region has no free holiday source to import from, so add its holidays by hand.",
  year_unsupported: "That year isn’t covered by the holiday source.",
  source_unavailable: "The holiday source didn’t answer. Nothing was changed — try again shortly.",
  source_unexpected: "The holiday source had nothing usable for that region and year. Nothing was changed.",
  read_failed: "We couldn’t check which holidays are already stored. Nothing was changed.",
  write_failed: "The holidays couldn’t be saved. Nothing was changed.",
  team_exists: "A team with that name already exists.",
  demo_cannot_manage: "Demo accounts can be members of a team, but can't manage one.",
  approver_needed: "Choose who should approve this request.",
  invalid_approver: "That person can't approve this request. Pick someone from the list.",
} as const satisfies Record<string, string>;

export type ErrorCode = keyof typeof ERROR_COPY;

/** User-facing copy for an error code, or the generic message for codes we don't know. */
export function copyFor(code: string): string {
  return Object.hasOwn(ERROR_COPY, code) ? ERROR_COPY[code as ErrorCode] : GENERIC_ERROR;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

type DbResponse<T> = {
  data: T | null;
  error: { message: string; details?: string | null } | null;
};

export function toActionResult<T>(res: DbResponse<T>): ActionResult<T> {
  if (!res.error) return { ok: true, data: res.data as T };
  const code = Object.hasOwn(ERROR_COPY, res.error.message) ? res.error.message : "unknown";
  return { ok: false, code, message: copyFor(code) };
}
