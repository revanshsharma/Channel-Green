/**
 * Founder slots: the first accounts to claim a doodle pet get a Founder number.
 * The count lives in server memory, so it starts again when the server restarts.
 * Repeat claims from the same account get the same number back.
 */
export class FounderSlots {
  private readonly byUid = new Map<string, number>();
  private taken = 0;

  constructor(private readonly slots: number) {}

  /** The account's founder number (1-based), or null when every slot is taken. */
  claim(uid: string): number | null {
    const have = this.byUid.get(uid);
    if (have !== undefined) return have;
    if (this.taken >= this.slots) return null;
    this.taken += 1;
    this.byUid.set(uid, this.taken);
    return this.taken;
  }

  get remaining(): number {
    return Math.max(0, this.slots - this.taken);
  }
}
