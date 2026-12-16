/** Lets async work detect that it was superseded or cancelled (e.g. dialog closed mid-request). */
export class RequestGate {
  private current = 0;

  begin(): number {
    return ++this.current;
  }

  isCurrent(token: number): boolean {
    return token === this.current;
  }

  invalidate(): void {
    this.current++;
  }
}
