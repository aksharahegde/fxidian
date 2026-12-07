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
