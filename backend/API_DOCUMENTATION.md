
# CareerPath AI – Backend API Documentation

## Base URL

http://localhost:8000

## Frontend Configuration

Frontend URL: http://localhost:5173

CORS is configured to allow:
- http://localhost:5173
- http://127.0.0.1:5173

Google Sign-In also requires the frontend origin to be listed under
**Authorized JavaScript origins** for the OAuth client in Google Cloud Console.

---

## 1. User Authentication

### Register User
- Method: POST
- Endpoint: `/api/users/register`
- Content-Type: application/json

Request:
```json
{
  "full_name": "John Mathew",
  "email": "john@gmail.com",
  "location": "Chennai"
}
```

### Google Sign-in
- Method: POST
- Endpoint: `/api/users/google`

Request:
```json
{
  "id_token": "GOOGLE_ID_TOKEN"
}
```

### Get Current User
- Method: GET
- Endpoint: `/api/users/me`
- Authentication: `careerpath_session` HTTP-only cookie

---

## 2. Resume Management

### Upload Resume
- Method: POST
- Endpoint: `/api/resumes/upload`
- Content-Type: multipart/form-data

Fields:
- `user_id`: integer
- `file`: PDF or DOCX file (maximum 10 MB)

### Get User Resumes
- Method: GET
- Endpoint: `/api/resumes/user/{user_id}`

### Analyze Resume
- Method: GET
- Endpoint: `/api/resumes/{resume_id}/analyze`

### Get Resume Analysis
- Method: GET
- Endpoint: `/api/resumes/{resume_id}/analysis`

Analysis responses include:
- `projects`: structured project entries with project-specific repository/demo URLs in `links`
- `profile_links`: general profile/contact links, separate from project links
- `extracted_links`: profile/contact URLs only; project URLs remain on their matching projects

### Save Resume Skills
- Method: POST
- Endpoint: `/api/resumes/{resume_id}/save-skills`

---

## 3. AI Resume Analysis

### Analyze Resume with AI
- Method: POST
- Endpoint: `/api/ai-resume/{resume_id}/analyze`
- Optional query parameter: `target_role`

Example:
`/api/ai-resume/1/analyze?target_role=Python Developer`

### Get AI Resume Analysis
- Method: GET
- Endpoint: `/api/ai-resume/{resume_id}/analysis`

---

## 4. Job Management

### Get Jobs
- Method: GET
- Endpoint: `/api/jobs/`
- Optional query parameters:
  - `search`
  - `location`
  - `job_type`

Example:
`/api/jobs/?search=Python&location=Chennai`

### Load Live Jobs
- Method: GET
- Endpoint: `/api/jobs/live`
- Authentication: `careerpath_session` HTTP-only cookie
- Optional query parameters:
  - `query` (defaults to `software engineer` for RapidAPI search)
  - `location`
  - `page` (defaults to `1`)
  - `limit` (defaults to `50`, maximum `100` jobs per page)
  - `num_pages` (defaults to `1`, maximum `10`)

The response contains `source` (`rapidapi`, `remotive`, `arbeitnow`,
`remotive+arbeitnow`, or `fallback`), `jobs`, `page`, `num_pages`, and
`has_more`. If RapidAPI fails or is not configured, the endpoint tries
Remotive and Arbeitnow before using stored jobs. Live listings are filtered
against existing records by stored provider ID, apply URL, and normalized
title/company. Fresh listings are stored so the existing job-match and ATS
scoring endpoints can process them. Supabase jobs are returned only when all
live providers fail, with `source: "fallback"`. Configure `RAPIDAPI_KEY` and
optionally `RAPIDAPI_HOST` in `backend/.env`; the host defaults to
`jsearch-ninja1.p.rapidapi.com`.

The public-provider fallback searches Remotive with `search={query}` and
requests Arbeitnow with `page={page}`. Provider names are reported in `source`
so the Jobs page can identify where fresh listings came from. Provider results
older than 30 days or marked expired/closed are excluded. Live job objects
include normalized `posted_at`, optional `expires_at`, and `is_live: true`;
database fallback objects have `is_live: false`. `page` has no fixed upper
bound, allowing continuous pagination without a 20-job total cap.

### Load Standalone Live Jobs
- Method: GET
- Endpoint: `/api/jobs/live/standalone`
- Authentication: `careerpath_session` HTTP-only cookie
- Optional query parameters:
  - `query`
  - `location`
  - `page` (defaults to `1`)
  - `limit` (defaults to `50`, maximum `100`)

This endpoint fetches directly from RapidAPI when `RAPIDAPI_KEY` is configured,
then falls back to Remotive and Arbeitnow. It never reads or writes the `jobs`,
`job_skills`, or provider-identity tables; provider listings and ATS match scores
are calculated in memory against the authenticated user's latest parsed resume.
Descriptions are reduced to role-specific content, and expired or older-than-30
day listings are excluded. Missing posting dates remain `null`. The response
includes `jobs`, `source`, `page`, `limit`, and `has_more`.
Raw provider listings are cached in process memory for 900 seconds by query,
location, page, and limit; ATS scores are recalculated per authenticated user.

### Create Job
- Method: POST
- Endpoint: `/api/jobs/`

### Add Job Skill
- Method: POST
- Endpoint: `/api/jobs/{job_id}/skills`

Request:
```json
{
  "skill_name": "Python"
}
```

### Get Job Skills
- Method: GET
- Endpoint: `/api/jobs/{job_id}/skills`

---

## 5. User Skills

### Add User Skill
- Method: POST
- Endpoint: `/api/users/{user_id}/skills`

Request:
```json
{
  "skill_name": "Python"
}
```

### Get User Skills
- Method: GET
- Endpoint: `/api/users/{user_id}/skills`

---

## 6. Job Matching

### Match User with All Jobs
- Method: GET
- Endpoint: `/api/matching/{user_id}`

Returns an array with each job's:
- `job_id`
- `job_title`
- `match_percentage`
- `matching_skills`
- `missing_skills`

### Match User with Job
- Method: GET
- Endpoint: `/api/matching/{user_id}/{job_id}`

Response includes:
- `match_percentage`
- `matching_skills`
- `missing_skills`

---

## 7. Skill Gap Analysis

### Analyze Skill Gap
- Method: GET
- Endpoint: `/api/skill-gap/{user_id}/{job_id}`

Response includes:
- `current_skills`
- `matching_skills`
- `missing_skills`
- `skill_gap_count`
- `completion_percentage`

---

## 8. Learning Recommendations

### Get Learning Recommendations
- Method: GET
- Endpoint: `/api/learning/{user_id}/{job_id}`

Response includes:
- `missing_skills`
- `total_recommendations`
- `recommendations`

---

## 9. Application Tracking

### Save Application
- Method: POST
- Endpoint: `/api/applications/{user_id}/{job_id}`

Request:
```json
{
  "notes": "Interested in this job"
}
```

### Save or Apply to a Live Job
- Method: POST
- Endpoint: `/api/applications/live`
- Authentication: `careerpath_session` HTTP-only cookie

The request includes `status` (`saved` or `applied`), job details (`title`,
`company`, `location`, `job_type`, `description`, `skills`), and optional
`apply_url`, `source`, `external_id`, `job_id`, and `ats_score`. The endpoint
reuses an integer job ID when valid, otherwise matches the title and company
before inserting a single `jobs` record. It then inserts or updates the
authenticated user's application. ATS score and source metadata are stored
alongside the application notes without requiring a schema migration.

### Get User Applications
- Method: GET
- Endpoint: `/api/applications/user/{user_id}`

### Update Application Status
- Method: PATCH
- Endpoint: `/api/applications/{application_id}/status`

Request:
```json
{
  "status": "applied"
}
```

Allowed statuses:
- saved
- applied
- interview
- rejected
- accepted

---

## 10. GitHub Integration

### Get GitHub Profile
- Method: GET
- Endpoint: `/api/github/{username}`

---

## 11. Utility Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` | Backend welcome message |
| GET | `/health` | Health check |
| GET | `/db-status` | Database status |

---

## Important Notes

1. All JSON requests should use `Content-Type: application/json`, except resume uploads.
2. Resume uploads use `multipart/form-data`.
3. Replace `{user_id}`, `{job_id}`, `{resume_id}` and `{application_id}` with actual database IDs.
4. The frontend should use the exact HTTP methods and endpoint paths documented above.
5. Backend CORS allows the frontend at `http://localhost:5173`.
6. The frontend and backend must agree on these routes before integration.
