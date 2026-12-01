# IE Study

A private study site for Industrial Engineering students.

## Run locally
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```
Content lives in `content/<course>/` (see `content/FORMAT.md`) and is bundled at build time.
Progress is stored in the browser (localStorage) until the Supabase sync in session 5.
