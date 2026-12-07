export interface ApprovalRequest {
  tool: 'edit_note' | 'create_note';
  path: string;
  before: string;
  after: string;
  callId: string | null;
}

export interface ApprovalDecision {
  approved: boolean;
  autoApplyRest: boolean;
}

export interface Approver {
  confirm(req: ApprovalRequest): Promise<ApprovalDecision>;
}

export class SessionApprover implements Approver {
  private sessionAuto = false;

  constructor(
    private readonly modal: (req: ApprovalRequest) => Promise<ApprovalDecision>,
    private readonly isGlobalAutoApply: () => boolean,
    private readonly onPrompt?: (req: ApprovalRequest) => void,
  ) {}

  async confirm(req: ApprovalRequest): Promise<ApprovalDecision> {
    if (this.isGlobalAutoApply() || this.sessionAuto) {
      return { approved: true, autoApplyRest: false };
    }
    this.onPrompt?.(req);
    const decision = await this.modal(req);
    if (decision.approved && decision.autoApplyRest) this.sessionAuto = true;
    return decision;
  }

  resetSession(): void {
    this.sessionAuto = false;
  }
}

export class AutoApprover implements Approver {
  confirm(): Promise<ApprovalDecision> {
    return Promise.resolve({ approved: true, autoApplyRest: false });
  }
}
