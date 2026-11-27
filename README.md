# CloudCloset

CloudCloset is a plain HTML, CSS, and JavaScript wardrobe app backed by AWS. API Gateway invokes Lambda functions that store item data in DynamoDB and photos in S3. The app uses AWS directly. It has no local mock API or mock data, and it does not use Rekognition.

## Features

- Add JPEG or PNG clothing photos up to 4 MB with a title and category.
- Filter, edit, and remove wardrobe items.
- Generate an outfit and swap individual pieces.
- Preview the selected garment photos in a collage.

The outfit preview is a collage, not a realistic virtual try-on.

## Run locally

Requirements: Python 3.9 or later, and the AWS resources described in [AWS setup](#aws-setup-mumbai). If you haven't created them, do that first.

1. If `.env` does not exist, copy `.env.example` to `.env`.
2. Set these values in `.env`, using your API Gateway Invoke URL with no route at the end:

   ```env
   API_URL=https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com
   PORT=8000
   ```

3. From the project root, run:

   ```bash
   python3 server.py
   ```

4. Open [http://localhost:8000](http://localhost:8000).

Do not open `static/index.html` directly or use VS Code Live Server. `server.py` reads `.env` and provides the `/api/config` route that gives the app its `API_URL`. The browser sends all wardrobe and outfit requests to API Gateway. There is no `DATA_MODE` setting.

## Deploy the website to Vercel

Vercel hosts the static files in `static/` and runs `api/config.mjs` as a small
serverless endpoint. AWS API Gateway, Lambda, S3, and DynamoDB continue to power
the app; do not add AWS access keys to Vercel.

1. Push this project to a GitHub repository, then import that repository in
   Vercel, or deploy the project directory with the Vercel CLI.
2. In Vercel project settings, use the project root as the **Root Directory**,
   select **Other** as the framework preset, leave **Build Command** and
   **Install Command** empty, and set **Output Directory** to `static`.
   `vercel.json` also sets the output directory to `static`.
3. Add the environment variable `API_URL` with your API Gateway Invoke URL,
   such as `https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com`. Do not
   include a route like `/wardrobe` or a trailing slash. Add it to the
   **Production** environment (and Preview too if you want preview deployments
   to work), then deploy or redeploy.
4. In **API Gateway → your HTTP API → CORS**, add your exact Vercel production
   origin, such as `https://your-project.vercel.app`, to **Allowed origins**.
   Keep `http://localhost:8000` if you still use the local site. Keep the
   existing methods `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS`, header
   `content-type`, and credentials disabled. Save; the `$default` auto-deploy
   stage applies the change.
5. Open `https://your-project.vercel.app/api/config`. It should return JSON
   containing your API URL. Then open the Vercel site and try loading the
   wardrobe, adding an image, editing/removing an item, and generating an
   outfit.

Vercel preview deployments use different origins. To test one, add that exact
preview URL to API Gateway CORS, or test through the production deployment.
Keep the S3 bucket private: the Lambda functions provide expiring presigned
image URLs. Never put AWS credentials in Vercel environment variables; only
the public API endpoint is needed by this frontend.

## AWS architecture

- **API Gateway** (HTTP API) exposes the app routes.
- **Lambda** (three functions) handles uploads, wardrobe changes, and outfit selection.
- **S3** stores clothing photos in a private bucket.
- **DynamoDB** stores item IDs, titles, categories, and S3 object keys in `WardrobeItems`, keyed by `item_id`.

| Method   | Route                 | Lambda                |
| -------- | --------------------- | --------------------- |
| `POST`   | `/upload`             | `UploadClothingItem`  |
| `GET`    | `/wardrobe`           | `GetWardrobe`         |
| `PUT`    | `/wardrobe/{item_id}` | `GetWardrobe`         |
| `DELETE` | `/wardrobe/{item_id}` | `GetWardrobe`         |
| `GET`    | `/outfit`             | `GetOutfitSuggestion` |

## Project structure

```text
cloudcloset/
├── api/
│   └── config.mjs               Vercel function that returns API_URL
├── static/                       Website files and static assets
│   ├── index.html
│   ├── main.js
│   ├── styles.css
│   ├── favicon.svg
│   └── image-unavailable.svg
├── lambdas/                      Lambda source and IAM policy template
│   ├── outfit.py
│   ├── upload.py
│   ├── wardrobe.py
│   └── lambda_role_policy.json
├── .env                          Local settings (not committed)
├── .env.example                  Safe configuration template
├── .gitignore
├── vercel.json                  Vercel static output configuration
├── README.md                     Project overview and AWS setup
└── server.py                     Local web server and config endpoint
```

The Lambda ZIP files are generated in `lambdas/` when you follow the setup
steps; `.gitignore` excludes them because they can be rebuilt from the Python
source files.

## Images and access

- Keep the S3 photo bucket private. Do not add a public bucket policy.
- Lambda returns presigned image URLs that last up to one hour. Loading wardrobe and outfit data creates fresh URLs.
- The Lambda execution role needs permission to put and read photos (including `s3:GetObject`).
- Removing a wardrobe item deletes its DynamoDB record, but **not** its photo in S3.
- Never put AWS access keys in the browser or the `.env` file.

---

## AWS setup (Mumbai)

Follow these steps in order.

### Before you begin

- In the AWS Console, select **Asia Pacific (Mumbai) `ap-south-1`** and keep it selected for every regional service.
- You need permission to create S3 buckets, DynamoDB tables, IAM roles and policies, Lambda functions, and API Gateway APIs.
- From the project root, create the Lambda ZIP files (macOS or Linux). Run these again after changing the code:

  ```bash
  zip -j lambdas/upload.zip lambdas/upload.py
  zip -j lambdas/wardrobe.zip lambdas/wardrobe.py
  zip -j lambdas/outfit.zip lambdas/outfit.py
  ```

  Each ZIP has its Python file at the top level. These commands package only that file, so add any shared code or extra libraries the function needs. The ZIPs are build files and should not be committed.

### 1. Create a private S3 bucket

1. Open **S3 → Buckets → Create bucket**.
2. Enter a globally unique, lowercase name, such as `yourname-cloudcloset-images`.
3. Set the region to **Asia Pacific (Mumbai) `ap-south-1`**.
4. Leave **Block all public access** enabled. Keep the other defaults and create the bucket.
5. Copy the exact bucket name for the IAM policy and the `BUCKET_NAME` environment variable.

### 2. Create the DynamoDB table

1. Open **DynamoDB → Tables → Create table**.
2. Set **Table name** to `WardrobeItems`.
3. Set **Partition key** to `item_id` with type **String**. Do not add a sort key.
4. Select **On-demand** capacity and create the table.
5. Wait until the table status is **Active**.

### 3. Create the Lambda execution role

1. Open **IAM → Roles → Create role**.
2. Choose **AWS service** as the trusted entity, then **Lambda**.
3. Attach the AWS managed policy **AWSLambdaBasicExecutionRole**, which lets the functions write CloudWatch logs.
4. Name the role `CloudClosetLambdaRole` and create it.
5. Open the role and choose **Add permissions → Create inline policy → JSON**.
6. Paste in the contents of `lambdas/lambda_role_policy.json`.
7. In the console editor, replace both placeholders:
   - `REPLACE_WITH_IMAGE_BUCKET` with your exact bucket name.
   - `REPLACE_WITH_ACCOUNT_ID` with your 12-digit AWS account ID.

   The policy already specifies `ap-south-1`.

8. Name the policy `CloudClosetDataAccess` and save it.

Use this role for all three functions. Do not attach `AdministratorAccess`.

### 4. Create and deploy the Lambda functions

| Function name         | ZIP                    | Handler                   |
| --------------------- | ---------------------- | ------------------------- |
| `UploadClothingItem`  | `lambdas/upload.zip`   | `upload.lambda_handler`   |
| `GetWardrobe`         | `lambdas/wardrobe.zip` | `wardrobe.lambda_handler` |
| `GetOutfitSuggestion` | `lambdas/outfit.zip`   | `outfit.lambda_handler`   |

For each function:

1. Open **Lambda → Functions → Create function → Author from scratch**.
2. Enter the function name and select **Python 3.12**.
3. Under permissions, select **Use an existing role → CloudClosetLambdaRole**, then create the function.
4. In the **Code** tab, select **Upload from → .zip file**, upload the matching ZIP as it is, and click **Deploy** if prompted.
5. Under **Runtime settings → Edit**, set the handler from the table and save.
6. Under **Configuration → Environment variables**, add and save:
   - `BUCKET_NAME`: your exact S3 bucket name
   - `TABLE_NAME`: `WardrobeItems`

If a function already exists, check its region, role, handler, and environment variables, then upload the matching ZIP. Lambda functions cannot be moved between regions, so recreate any function that is outside Mumbai.

### 5. Create the API Gateway HTTP API

1. Open **API Gateway → Create API → HTTP API → Build**.
2. Name it `CloudClosetAPI`.
3. Add each route in the [AWS architecture](#aws-architecture) table and connect it to the listed Lambda in Mumbai. If the wizard does not allow this, create the API first, then use **Routes → Create** and attach the integrations.
4. Use payload format version **2.0**. Allow API Gateway to add permission to invoke the functions if asked.
5. Open **CORS**, configure these settings, and save:

   | Setting           | Value                                     |
   | ----------------- | ----------------------------------------- |
   | Allowed origin    | `http://localhost:8000`                   |
   | Allowed methods   | `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS` |
   | Allowed headers   | `content-type`                            |
   | Exposed headers   | None                                      |
   | Allow credentials | No                                        |

6. Open **Stages**, use the `$default` stage, and turn on **Auto-deploy**. Route and integration changes will then deploy automatically.
7. Copy the **Invoke URL**, for example `https://abc123.execute-api.ap-south-1.amazonaws.com`. It should have no route at the end.

### 6. Connect and run the app

Follow [Run locally](#run-locally), using the Invoke URL from Step 5. If you change `PORT`, update the CORS allowed origin and the address you open to match.

### 7. Verify the connection

1. Open `API_URL/wardrobe` in a browser, replacing `API_URL` with your Invoke URL. A new table should return `{"items":[]}`.
2. Open `API_URL/outfit`. With an empty table, `top`, `bottom`, and `shoes` should be `null`.
3. In the app, upload a small JPEG or PNG with a title and category.
4. Confirm that the image and item appear, then try editing and removing it.
5. Add one item from each category and click **Build my look**.

## Troubleshooting

| Problem                                  | What to check                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 403 or `Not Found`                       | Use the API Invoke URL from `ap-south-1` and check that the route and method exist. With `$default`, do not add a stage name to the URL.                |
| Browser CORS error                       | Match the CORS settings in Step 5, save them, and open the app at the exact allowed origin.                                                             |
| Lambda returns 500                       | Open **Lambda → function → Monitor → View CloudWatch logs**. Check the environment variables, role policy, and that the bucket and table are in Mumbai. |
| Photo does not show after upload         | Keep the bucket private. Check `BUCKET_NAME` on all functions and `s3:GetObject` in the role, then reload for a fresh URL.                              |
| Lambda cannot be selected in API Gateway | Switch the console to Mumbai and confirm that the function exists there.                                                                                |
