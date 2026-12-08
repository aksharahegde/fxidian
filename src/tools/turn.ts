export interface TurnInfo {
  activePath: string | null;
}

export class TurnRef {
  current: TurnInfo | null = null;
}
