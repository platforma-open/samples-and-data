import type { ArgsIssue } from "@platforma-sdk/model";
import type { BlockData } from "./args";
import { designLabel } from "./args";
import { conflictOf } from "./design_tensors/conflict";
import { validateMultiplexingRules } from "./multiplexing-rules-validation";
import { validateDatasets } from "./validate_datasets";

/**
 * Lists what keeps the block from running. Dataset problems are checked first;
 * the multiplexing rules and the applied designs are checked only once the datasets
 * themselves are runnable, and every rule issue blocks Run, warnings included.
 */
export function blockArgsIssues(data: BlockData): ArgsIssue[] {
  const datasetIssues = validateDatasets(data.datasets);
  if (datasetIssues.length > 0) return datasetIssues;

  const issues = designIssues(data);
  const ruleIssues = validateMultiplexingRules(data.datasets, data.sampleLabels);
  if (ruleIssues.length > 0) {
    issues.unshift({
      severity: "error",
      message: ruleIssues.map((i) => `${i.datasetLabel}: ${i.message}`).join(" | "),
    });
  }
  return issues;
}

/**
 * An applied design is published as Apply stored it, so one that names a sample the block
 * no longer has, or whose drawing no longer applies, would go out wrong. Added samples and
 * changed labels only show on the design's page.
 */
function designIssues(data: BlockData): ArgsIssue[] {
  return (data.designs ?? []).flatMap((design, index): ArgsIssue[] => {
    if (design.applied === undefined) return [];
    const conflict = conflictOf(design.applied, data);
    const name = designLabel(design, index);
    if (conflict === "invalid") {
      return [
        {
          severity: "error",
          message: `${name}: the applied drawing is no longer valid. Apply it again.`,
        },
      ];
    }
    if (conflict !== undefined && conflict.removed > 0) {
      const removed =
        conflict.removed === 1
          ? "1 sample it names was"
          : `${conflict.removed} samples it names were`;
      return [{ severity: "error", message: `${name}: ${removed} removed. Apply it again.` }];
    }
    return [];
  });
}
