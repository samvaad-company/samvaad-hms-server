/** Nurses' work: tasks a doctor gives, and the fixed checklist every nurse does each day. Shared by server and web. */
export interface NursePerson { userId: number; name: string; role: string }

export interface NurseTaskDTO {
  id: number;
  title: string;
  details: string;
  patientName: string;
  priority: "Normal" | "Urgent";
  dueOn: string;
  nurses: NursePerson[];
  assignedBy: string;
  done: boolean;
  doneBy: string | null;
  doneAt: string | null;
  /** The signed-in person may mark it done or undo it. */
  canComplete: boolean;
  canRemove: boolean;
}

export interface DailyItem { id: number; title: string }

export interface DailyNurseRow extends NursePerson {
  /** Item id → time it was ticked ("9:05 AM"). */
  ticks: Record<number, string>;
}

export interface DailyBoardDTO {
  date: string;
  today: string;
  items: DailyItem[];
  nurses: DailyNurseRow[];
  /** The last 7 days up to `date`: ticks made out of ticks expected. */
  history: { date: string; done: number; expected: number }[];
  /** The signed-in nurse's own id when they may tick this day, else null. */
  tickAs: number | null;
  canManageItems: boolean;
}

export interface NurseTaskPageDTO {
  tasks: NurseTaskDTO[];
  nurses: NursePerson[];
  canAssign: boolean;
}
