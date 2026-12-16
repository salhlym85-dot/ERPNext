# Source reduction phase 2 — sales target analytics

Phase 1 deployment evidence: user log for 53ca274fb159 confirms Docker image build, successful backup, migration, removed_analytics_verified=6 and restart of six app services. This is not yet a transactional regression test.

Remove the three mutually dependent item-group target variance reports together (16 tracked files). Move the two shared test fixture functions into the retained Target Detail test module, preserving both existing validation test methods. Remove 3 legacy workspace links. Preserve target master data, sales order/invoice logic, commission rules, accounting and other reports. Separate idempotent post-model-sync patch, since the previous patch already ran. Existing preview updater explicitly removes all nine approved source folders and verifies both groups after migration. No visual design change.

Runtime validation of this revision is pending. Verify both removal counts, retained Target Detail and core transaction tests before pruning shared engines. Historical translation entries remain, and layer-based preview builds do not shrink the original image layers.
