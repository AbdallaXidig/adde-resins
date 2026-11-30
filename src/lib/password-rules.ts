/** Returns a problem with the password in plain words, or null when it is acceptable. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < 10) return "Use at least 10 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use both letters and numbers.";
  const lower = password.toLowerCase();
  if (email && lower.includes(email.toLowerCase().split("@")[0])) return "Don't use your email name in the password.";
  if (/^(.)\1+$/.test(password) || ["password1", "1234567890", "qwerty1234", "adde123456"].some((w) => lower.includes(w))) return "That password is too easy to guess.";
  return null;
}
