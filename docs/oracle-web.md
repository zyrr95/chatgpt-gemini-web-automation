# Oracle Web API and Operations

`oracle-web` turns the authenticated ChatGPT and Gemini websites into a small asynchronous HTTP
API. The same process serves a lightweight browser UI.

## Architecture

- ChatGPT chat, Deep Research, and image generation use Oracle's CDP automation.
- Gemini chat and image generation use Oracle's Gemini browser client.
- Gemini Deep Research uses a narrow, locally patched `10x-chat` adapter.
- Jobs run one at a time because the authenticated browser profiles are shared resources.
- API jobs are kept in memory. Restarting `oracle-web` clears the job list, but generated files
  remain under the configured jobs directory.

The public API uses stable semantic model tiers:

| API model  | Meaning                      | Current browser behavior                 |
| ---------- | ---------------------------- | ---------------------------------------- |
| `fast`     | Lowest-latency general model | ChatGPT Instant; Gemini Flash family     |
| `thinking` | Higher-reasoning model       | ChatGPT High/Thinking; Gemini Pro family |

Legacy values remain accepted: `instant` and `flash` map to `fast`; `pro` maps to `thinking`.
Vendor labels are resolved centrally, so API callers do not need to change when a website renames
its model.

## Open the UI

On the Mac, double-click `Oracle Web UI.command`. It:

1. Reads the API token from Oracle1 over SSH.
2. Creates an SSH tunnel from local port `8790` to Oracle1.
3. Opens the UI and imports the token from a URL fragment.
4. Removes the token fragment from the address bar.

To create the tunnel manually:

```bash
ssh -N -L 8790:127.0.0.1:8790 oracle1
```

Then open <http://127.0.0.1:8790/>.

## Obtain the API token

The gateway token is not an OpenAI or Google API key. It is a private bearer token generated for
this service and stored only on Oracle1:

```bash
export ORACLE_WEB_TOKEN="$(
  ssh oracle1 "sudo sed -n 's/^ORACLE_WEB_TOKEN=//p' /etc/oracle-web/oracle-web.env"
)"
```

Verify that a token was loaded without printing it:

```bash
test -n "$ORACLE_WEB_TOKEN" && echo "token loaded"
```

Never commit `/etc/oracle-web/oracle-web.env`, paste the token into documentation, or put it in a
query string. Send it in the `Authorization` header.

To rotate the token:

```bash
NEW_TOKEN="$(openssl rand -hex 24)"
ssh oracle1 "sudo sed -i.bak \
  's/^ORACLE_WEB_TOKEN=.*/ORACLE_WEB_TOKEN=$NEW_TOKEN/' \
  /etc/oracle-web/oracle-web.env &&
  sudo systemctl restart oracle-web"
unset NEW_TOKEN
```

After rotation, reopen `Oracle Web UI.command` so the UI imports the new token.

## Use the API

Health and capabilities do not require authentication:

```bash
curl http://127.0.0.1:8790/health
curl http://127.0.0.1:8790/api/capabilities
```

Create a task:

```bash
JOB_JSON="$(
  curl -fsS -X POST http://127.0.0.1:8790/api/jobs \
    -H "Authorization: Bearer $ORACLE_WEB_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{
      "provider": "chatgpt",
      "feature": "research",
      "model": "thinking",
      "prompt": "Research the current HTTP 202 semantics and cite primary sources."
    }'
)"
echo "$JOB_JSON"
```

The create call returns HTTP `202` and a job `id`. Poll it until `status` is `completed` or
`failed`:

```bash
JOB_ID="$(printf '%s' "$JOB_JSON" | node -pe \
  'JSON.parse(require("fs").readFileSync(0, "utf8")).id')"

while :; do
  RESULT="$(
    curl -fsS \
      -H "Authorization: Bearer $ORACLE_WEB_TOKEN" \
      "http://127.0.0.1:8790/api/jobs/$JOB_ID"
  )"
  STATUS="$(printf '%s' "$RESULT" | node -pe \
    'JSON.parse(require("fs").readFileSync(0, "utf8")).status')"
  printf 'status=%s\n' "$STATUS"
  case "$STATUS" in
    completed|failed) printf '%s\n' "$RESULT"; break ;;
    *) sleep 5 ;;
  esac
done
```

Request fields:

| Field         | Values                      | Notes                                 |
| ------------- | --------------------------- | ------------------------------------- |
| `provider`    | `chatgpt`, `gemini`         | Required                              |
| `feature`     | `chat`, `research`, `image` | Required                              |
| `model`       | `fast`, `thinking`          | Required; legacy aliases are accepted |
| `prompt`      | non-empty string            | Required                              |
| `aspectRatio` | for example `1:1`, `16:9`   | Optional; used by image generation    |

Job statuses are `queued`, `running`, `completed`, and `failed`. Deep Research commonly takes
5-15 minutes and can take up to an hour. A long-running `running` status is not by itself a
failure.

Completed image or report jobs can include artifacts:

```bash
curl -fS \
  -H "Authorization: Bearer $ORACLE_WEB_TOKEN" \
  -o output.png \
  "http://127.0.0.1:8790/api/jobs/$JOB_ID/artifacts/output.png"
```

Use the exact artifact `name` and `url` returned by the job. The artifact endpoint also requires
the bearer token.

Common responses:

- `400`: invalid provider, feature, model, prompt, or aspect ratio.
- `401`: missing or incorrect bearer token.
- `404`: unknown job or artifact. This also occurs for old job IDs after a service restart.

## Server management

The production paths on Oracle1 are:

| Purpose                 | Path                                                       |
| ----------------------- | ---------------------------------------------------------- |
| Application             | `/opt/oracle-web`                                          |
| Secret environment file | `/etc/oracle-web/oracle-web.env`                           |
| API job files           | `/home/ubuntu/.oracle/web-jobs`                            |
| ChatGPT browser profile | `/home/ubuntu/snap/chromium/common/oracle-browser-profile` |
| Gemini/10x-chat profile | `/home/ubuntu/.10x-chat`                                   |

Routine commands:

```bash
ssh oracle1 "sudo systemctl status oracle-web oracle-xvfb --no-pager"
ssh oracle1 "curl -fsS http://127.0.0.1:8790/health"
ssh oracle1 "sudo journalctl -u oracle-web -n 200 --no-pager"
ssh oracle1 "sudo journalctl -u oracle-web -f"
ssh oracle1 "sudo systemctl restart oracle-web"
```

`oracle-xvfb` supplies virtual display `:99`. Chromium runs in visible mode on that virtual display,
so no browser window appears on the local Mac while ChatGPT still receives normal headed-browser
behavior.

## Login maintenance

The Mac's Chrome login cannot be copied directly to Oracle1 because browser profiles and encrypted
cookies are machine-bound.

ChatGPT uses Oracle's persistent profile. When reauthentication is required, run a manual browser
task on Oracle1's virtual desktop and complete the login there.

Gemini Deep Research has a separate `10x-chat` profile. Check it with:

```bash
ssh oracle1 "sudo -u ubuntu -H env DISPLAY=:99 \
  PATH=/opt/oracle-node/bin:/usr/local/bin:/usr/bin:/bin \
  /opt/oracle-web/shims/10x-chat login --status"
```

Reauthenticate Gemini from Oracle1's desktop:

```bash
sudo -u ubuntu -H env DISPLAY=:99 \
  PATH=/opt/oracle-node/bin:/usr/local/bin:/usr/bin:/bin \
  /opt/oracle-web/shims/10x-chat login gemini
```

Do not run multiple login or Research processes against the same profile simultaneously.

## Deploy an update

Run verification locally first:

```bash
pnpm format:check
pnpm lint
pnpm test
pnpm build
```

Create a rollback copy on Oracle1, sync the repository without local secrets or generated files,
then restart:

```bash
STAMP="$(date +%Y%m%d-%H%M%S)"
ssh oracle1 "sudo cp -a /opt/oracle-web /opt/oracle-web.rollback.$STAMP"

rsync -az --delete \
  --exclude .git \
  --exclude node_modules \
  --exclude avatar-ai.png \
  --exclude deep-research-report.md \
  ./ oracle1:/opt/oracle-web/

ssh oracle1 "cd /opt/oracle-web &&
  /opt/oracle-node/bin/pnpm install --frozen-lockfile &&
  /opt/oracle-node/bin/pnpm build &&
  sudo systemctl restart oracle-web &&
  curl -fsS http://127.0.0.1:8790/health"
```

The service environment and authenticated profiles live outside `/opt/oracle-web`, so normal
deploys do not overwrite them.

To roll back:

```bash
ssh oracle1 "sudo systemctl stop oracle-web &&
  sudo mv /opt/oracle-web /opt/oracle-web.failed &&
  sudo cp -a /opt/oracle-web.rollback.<timestamp> /opt/oracle-web &&
  sudo systemctl start oracle-web"
```

## Troubleshooting

`unauthorized`
: Reload the token from Oracle1, confirm the request uses `Authorization: Bearer ...`, and reopen
the desktop shortcut after token rotation.

`Not logged in to Gemini`
: Run the Gemini login-status command. If the Gemini page shows `Sign in`, reauthenticate the
`/home/ubuntu/.10x-chat` profile; Google cookies can be revoked even when cookie files still
exist.

ChatGPT model selector or browser startup failure
: Check `journalctl`. The gateway removes stale Chromium `SingletonLock`, `SingletonCookie`, and
`SingletonSocket` files only when their recorded local process is no longer alive, then retries
known startup failures once.

Gemini Deep Research tool missing
: The local shim patches the installed `10x-chat` browser adapter to follow Gemini's current
`Tools -> More uploads -> Deep research` menu. Verify
`ORACLE_TENX_CHAT_BIN=/opt/oracle-web/shims/10x-chat` in the service environment after upgrades.

Task appears stuck
: Research can legitimately run for many minutes. Inspect the job endpoint and service log before
restarting. A restart discards the in-memory job record and interrupts the active task.

## Verified behavior

On June 11, 2026, Oracle1 passed local unit, type, formatting, build, API health, and UI smoke tests.
ChatGPT Deep Research completed a live sourced report through the API in 12 minutes 23 seconds.
Keep this section updated when a provider's live Research path is retested after browser UI changes.
