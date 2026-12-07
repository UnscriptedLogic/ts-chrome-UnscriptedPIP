export interface PlayerStatus {
  open: boolean;
  error?: string;
  usePageButton?: boolean;
}

interface SourcePlayer {
  inspect(): PlayerStatus;
  toggle(): Promise<PlayerStatus>;
  startMulti(id: string): { started?: boolean; error?: string };
  version: string;
}

declare global {
  var unscriptedPipPlayer: SourcePlayer | undefined;
}
