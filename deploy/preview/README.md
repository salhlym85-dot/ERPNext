# Local preview (phase 1)

The phase 1 app changes are JSON definitions only. The PowerShell script in this directory builds a small overlay image on the exact locally installed ERPNext v16.63.0 image and copies the changed JSON files from the clean sumou-custom checkout into the app. It does not rebuild Frappe or JavaScript. It deliberately refuses non-JSON app changes and existing preview containers. Use the official frappe_docker custom-image build for later Python/JS/dependency changes.

From PowerShell, after fetching the development branch:

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\preview\Start-Preview.ps1"

Requires running Docker Desktop, the original stock pwd.yml at D:\ERPNext-Docker, and the installed frappe/erpnext:v16.63.0 image. The script generates sumou-preview.yml beside pwd.yml without editing the original. The distinct Compose project sumou-preview creates separate volumes and networks; it binds port 8081 to loopback only. Original site on port 8080 stays untouched. Do not use this with production or actual company data. Fresh demo account: Administrator / admin, if stock pwd.yml uses defaults.

Check initialization:

    docker compose -p sumou-preview -f D:\ERPNext-Docker\sumou-preview.yml ps -a
    docker compose -p sumou-preview -f D:\ERPNext-Docker\sumou-preview.yml logs create-site

Open http://localhost:8081 after site creation succeeds. Complete setup, verify navigation and accounting functionality against the phase 1 checklist. The script is a first-run preview helper, not a tested production deployment or upgrade procedure.

## Build and test without migrating the preview

For the current source-overlay development workflow, `Update-Preview.ps1 -BuildOnly`
builds the revision-specific image and Compose file without stopping or migrating
the running preview. This mode may be used from a clean `dot/next-*` feature
branch. Then pass the resulting `sumou-preview-<commit>.yml` to
`deploy/audit/Test-Core.ps1 -CandidateCompose <path> -RunId <unique-id>`.
The regression project must be new. The preview must not be upgraded until the
actual isolated tests and recovery check have succeeded.

The shared Compose guard checks the resolved resource names, local drivers,
expected service set, mount mappings, loopback port, app images, backend targets,
and ownership labels. It rejects shared/external resources and unexpected
consumer ownership. `Test-ComposeIsolation.ps1` exercises the validator with
safe and unsafe models without Docker; it does not establish actual site
isolation or backup recovery. Verify the real Windows Docker environment before
using any upgrade command. These helpers remain restricted to the stock
disposable single-site layout. They are not the SaaS production deployment.
