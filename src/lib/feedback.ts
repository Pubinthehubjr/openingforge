/** A feedback message, with what is needed to look into it. */
export function feedbackText(text: string, version: string, phone: string): string {
  return `OpeningForge feedback\n\n${text.trim()}\n\nVersion ${version}\n${phone}`;
}
