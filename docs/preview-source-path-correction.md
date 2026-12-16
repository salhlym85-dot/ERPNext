# Preview source-path validator correction

Operator update at 4a234c5273de stopped before image build because the path grammar rejected the internal dot in erpnext.bundle.js. The same issue would reject erpnext.bundle.scss. Both paths were already explicitly approved in the source allowlist.

Allow dot-separated filename components while retaining strict directory segments, approved file extensions, exact non-JSON allowlist and deletion boundaries. Directory traversal remains rejected. Pattern checks cover the two bundles, typical patches, deletions and traversal attempts. The cumulative GitHub comparison contains 155 ERPNext paths accepted by the revised grammar. No ERPNext source changes, no database changes, and no service stop occurred in the reported failed run. Windows PowerShell execution and the candidate asset build still require runtime verification.
