export interface Judge {
  id: string;
  vendor: string;
}

/** Judges never score a model from their own vendor: Anthropic/OpenAI/Google subjects get 2 judges, others get all 3. */
export function judgesFor(subjectVendor: string, judges: Judge[]): Judge[] {
  return judges.filter((j) => j.vendor.toLowerCase() !== subjectVendor.toLowerCase());
}
