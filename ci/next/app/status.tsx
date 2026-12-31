"use client";

import { useLearnerStore, usePath } from "@vch-lt/path/next";

export function Status() {
  const { user, getProgress, submitProgress } = usePath();
  const { learnerStore } = useLearnerStore();
  return (
    <button onClick={() => submitProgress("module-1")}>
      {user?.email} {getProgress("module-1")?.complete ? "Done" : "Not done"} {String(learnerStore?.notes ?? "")}
    </button>
  );
}
