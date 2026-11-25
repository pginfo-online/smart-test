# Smart File

Smart File is a private workspace for uploading, organizing, finding, previewing, and recovering files. The Next.js frontend talks to a TypeScript Express API. MongoDB stores account and workspace metadata. Cloudinary stores the original files as authenticated assets.

## Run locally

Use Node.js 22.13 or newer in the Node.js 22 release line. You need a MongoDB Atlas connection string for a database user with read/write access to your application database, and a Cloudinary product environment with an API key and secret. A local MongoDB replica set also works for development. MongoDB transactions require a replica set.

In the first terminal, from the project root:

```sh
cd backend
npm ci
cp .env.example .env
```

Set `MONGODB_URI`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `backend/.env`. Replace `JWT_SECRET` with a random value at least 32 characters long. Keep `CLIENT_URL=http://localhost:3000` for the default frontend address.

```sh
npm run dev
```

In the second terminal, from the project root:

```sh
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000) and create an account. Both development servers use the values in their example files by default. Express listens on port 4000 and Next.js forwards `/api/v1` to that server. Keep `NEXT_PUBLIC_API_URL=/api/v1` so the browser uses the same origin for session cookies, API calls, and file previews.

## File and folder behavior

- The default per-file limit is 10 MiB. `MAX_FILE_MB` controls the limit. `STORAGE_LIMIT_MB` sets the allowance for new accounts, which defaults to 1 GiB. Cloudinary also applies the raw-file limit for your plan. [Cloudinary plan limits](https://cloudinary.com/pricing/compare-plans)
- The uploader checks file signatures, structured Office packages, or UTF-8 text as appropriate. Allowed types include the document, image, video, and audio formats in the project brief, plus JSON, Markdown, logs, ZIP, GZIP, 7z, and RAR. SVG uploads must be static. Media playback depends on the browser’s codec support, and every active file can be downloaded.
- If a destination already contains a file with the same name, upload, move, and restore append a numeric suffix. Folder names are unique within their parent. Folders can have up to 32 levels of nesting.
- Deleting a folder removes its folder structure and moves its active files to Trash after confirmation. Restoring a file returns it to its original folder if that folder exists, or to the root otherwise. Trash continues to count toward the quota until permanent deletion succeeds.
- Search matches the beginning of a name or a word in the name, original filename, extension, category, and containing folder. Search and list results are paginated.

## Verify

```sh
cd backend
npm run build
npm test
```

The API integration suite launches an isolated MongoDB replica set and uses a test-only storage adapter. The first run may download a MongoDB binary. It covers authentication, ownership, uploads and quotas, folders, search, content delivery, favorites, and recoverable and permanent deletion.

```sh
cd frontend
npm run lint
npm run typecheck
npm run build
```

Run the frontend commands in a separate terminal from the project root.

## Deploy on Render and Vercel

1. Connect the source repository to Render as a Node Web Service. Set the root directory to `backend`, the build command to `npm ci --include=dev && npm run build`, the start command to `npm start`, and the health check to `/api/v1/health`. Set `NODE_ENV=production`, `MONGOMS_DISABLE_POSTINSTALL=1`, and your production settings from `backend/.env.example`. Render provides `PORT`. Set `TRUST_PROXY=1` when Render is the service’s immediate trusted proxy. Add the Render service’s outbound IP ranges to the Atlas project’s access list. [Render setup](https://render.com/docs/your-first-deploy) · [Render outbound IPs](https://render.com/docs/outbound-ip-addresses) · [Atlas connectivity](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
2. Import the repository into Vercel as a Next.js project with root directory `frontend`. Set `API_ORIGIN` to the HTTPS Render origin and `NEXT_PUBLIC_API_URL=/api/v1`. Set Render’s `CLIENT_URL` to the exact HTTPS Vercel origin and redeploy the API. If using separate repositories, use each project’s repository root. [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)
3. For a Cloudinary free account, enable PDF and archive delivery for this product environment if those formats are needed. Assets uploaded by Smart File still use authenticated delivery. Verify registration, a representative upload and preview, download, and permanent deletion through the deployed frontend. [Cloudinary delivery settings](https://cloudinary.com/documentation/image_delivery_options)

## Implementation checklist

- [x] Separate frontend and API, environment examples, health endpoint, and database indexes.
- [x] Registration, sign-in, session renewal after password change, logout, profile, avatar, and theme settings.
- [x] Dashboard statistics, storage usage, recent files, and activity from MongoDB.
- [x] File uploads with validation, progress, retry and cancellation. File and folder navigation, filters, sorting, bulk actions, previews, and downloads.
- [x] Categories, favorites, recent files, nested folders, Trash, restoration, and permanent deletion.
- [x] API integration tests, frontend lint and type checks, production builds, and desktop and mobile browser checks using the test database and storage adapter.
- [ ] Live Atlas and Cloudinary verification and Vercel/Render deployment. These require the target accounts and production configuration.
