# cc-timeline-mod

[English](README.md)

[Claude Code](https://claude.com/claude-code)와 [Herdr](https://herdr.dev) 데스크톱 앱에서 쓰는 에이전트 세션 타임라인입니다. 프롬프트마다 그 아래에서 실행된 도구 호출과 턴이 어떻게 끝났는지를 대화 옆에 보여 줍니다.

## 기능

**Claude Code** (`claude/agent-timeline/`, Claude Code mod)

- transcript 옆 **Timeline** pane: 프롬프트, 알림, 연속된 도구 호출을 한 줄로 묶은 행(`⚙ 3 tools · Bash 2 · Read`), 턴 종료를 보여 줍니다.
- 행을 클릭하면 전체 텍스트가 펼쳐지고, 도구 묶음은 호출마다 한 줄씩 펼쳐집니다. `↗`를 누르면 transcript가 그 행으로 스크롤됩니다.
- `/timeline`으로 pane을 열고 닫습니다. 데스크톱 앱에서는 옆 pane들 사이에, 터미널에서는 fullscreen transcript 옆에 붙습니다.
- 모든 세션을 `~/.claude/agent-timeline/`에 기록하고, Herdr 패널이 이 기록을 읽습니다.
- `/resume`, `/clear`, `/branch`를 따라갑니다. pane과 Herdr 패널이 터미널에서 지금 실행 중인 세션으로 바뀝니다. mod 설치 전에 만든 세션은 transcript에서 타임라인을 복원합니다(시간 정보는 없음).

**Herdr** (`herdr/timeline/mods/agent-timeline/`, Herdr mod)

- 포커스된 에이전트의 타임라인을 보여 주는 패널입니다. 터미널을 옮겨 다니면 포커스를 따라갑니다.
- 탭 바의 Files, Changes 옆에 **Timeline** 토글이 생깁니다.
- **Sessions**에서 기록된 세션을 최신순으로 볼 수 있습니다. 세션을 골라 읽거나, 새 탭에서 **Resume**하거나, 아직 실행 중이면 **Go to**로 그 터미널로 이동합니다.
- 행의 포커스 버튼을 누르면 에이전트 자신의 transcript가 그 행으로 스크롤됩니다(에이전트 터미널에 `/timeline-jump <row id>`를 입력합니다).
- `herdr-app do agent-timeline.sessions`, `agent-timeline.expand`, `agent-timeline.collapse` 명령을 `keys.json`에 단축키로 지정할 수 있습니다.

Herdr 패널에는 Herdr 안에서 시작했고 Claude Code mod가 설치된 Claude Code 세션만 나타납니다.

## 설치

### Claude Code mod

Claude Code 프롬프트에서:

```
/plugin install agent-timeline --marketplace mintonnee/cc-timeline-mod
```

marketplace 추가를 묻는 질문에 `y`로 답한 다음 설치 범위(scope)를 고릅니다.

### Herdr mod

Herdr 안에서 실행 중인 에이전트에게 이렇게 요청하세요.

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/mintonnee/cc-timeline-mod/tree/main/herdr/timeline
```

에이전트가 [`herdr/timeline/RECIPE.md`](herdr/timeline/RECIPE.md)를 따라 `mods/agent-timeline`을 복사하고, 설치된 Herdr의 탭 바로 `sheet-tabs-timeline`을 만들고, `main-timeline` 레이아웃을 추가한 뒤 그 레이아웃으로 전환합니다.
탭 바는 Files, Changes, Timeline 버튼을 탭과 같은 모양으로 그리고, 페이지가 열린 버튼은 아래 패널과 이어집니다. 오른쪽 패널에는 타임라인 페이지를 추가합니다.
`ctrl-shift-l`로 원래 레이아웃으로 돌아갈 수 있습니다.

직접 설치하려면 Node 18 이상이 필요합니다.

```sh
git clone https://github.com/mintonnee/cc-timeline-mod.git
cd cc-timeline-mod
node scripts/sync-herdr.mjs
herdr-app do layout.switch '{"name":"main-timeline"}'
```

스크립트는 mod를 `~/.config/herdr-app/mods`에 복사하고, 설치된 Herdr의 `sheet-tabs`로 `sheet-tabs-timeline`을 만든 뒤 `main-timeline` 레이아웃을 고칩니다. 이 레이아웃은 처음 실행할 때 설치된 Herdr의 `main`을 복사해 만듭니다(Herdr 기본 mod와 레이아웃은 read-only라서 복사본을 고칩니다).
탭 바 패치는 바꿀 코드를 정확히 지정해 둡니다. Herdr 업데이트로 그 코드가 바뀌면 잘못 고치지 않고 에러를 내며 멈춥니다. Herdr를 업데이트한 뒤에는 스크립트를 다시 실행하세요.

- `--layout <name>`: 직접 만든 다른 레이아웃(예: 다른 mod가 이미 고친 레이아웃)을 고칩니다. Herdr의 `sheet-tabs` 탭 바를 쓰는 레이아웃이어야 합니다.
- `--rebuild`: Herdr 업데이트로 `main`이 바뀌었을 때, 지금의 `main`에서 `main-timeline`을 다시 만듭니다.
- `--remove`: 스크립트가 설치한 것을 모두 지웁니다. `herdr-app do layout.switch '{"name":"main"}'`으로 Herdr 기본 레이아웃으로 돌아갑니다.

레이아웃을 바꾸지 않고, 포커스된 터미널 옆에 패널을 pane으로 열 수도 있습니다.

```sh
herdr-app do pane.split '{"direction":"right","mod":"agent-timeline"}'
```

## 구성

| 부분 | 폴더 | 하는 일 |
| --- | --- | --- |
| Claude Code mod | `claude/agent-timeline/` | 턴과 도구 호출을 `~/.claude/agent-timeline/`에 기록하고 Timeline pane을 그립니다 |
| Herdr mod | `herdr/timeline/mods/agent-timeline/` | 그 폴더를 지켜보며 포커스된 에이전트의 타임라인을 그립니다 |
| sync 스크립트 | `scripts/` | Herdr mod를 복사하고, Timeline 버튼이 들어간 탭 바를 만들고, 레이아웃을 고칩니다 |

두 mod는 파일로만 정보를 주고받습니다.

- `sessions/<sessionId>.json`: 세션 하나의 타임라인(최근 이벤트 400개)입니다. 바뀔 때마다 통째로 다시 씁니다.
- `heads/<sessionId>.json`: 세션 목록에 보이는 정보입니다. 폴더, 첫 프롬프트와 최근 프롬프트, 턴이 실행 중인지가 들어 있습니다.
- `terminals/<address>.json`: Herdr 터미널(`HC_TERMINAL_ID`)이 어떤 세션을 실행 중인지 적어 둡니다.

## 개발

```sh
mise install
pnpm install
claude --plugin-dir "$PWD/claude/agent-timeline"   # 이 폴더의 Claude Code mod를 불러온 세션. 저장하면 다시 로드됩니다
pnpm dev:herdr      # 저장할 때마다 Herdr mod를 다시 복사합니다. 앱이 hot-reload합니다
pnpm test           # 양쪽 순수 로직의 단위 테스트
pnpm verify         # 테스트, `claude plugin validate`, `herdr-app check`
pnpm typecheck      # Claude Code가 mod를 한 번 불러와 타입 파일을 만든 뒤에 동작합니다
```

Herdr 앱은 심볼릭 링크로 연결한 mod 폴더를 hot-reload하지 않아서 mod를 복사하는 방식을 씁니다.

`herdr/timeline/`은 Herdr 공유 형식의 폴더입니다. `RECIPE.md`는 설치하는 에이전트가 따르는 지시서이고 `preview.png`는 미리보기 이미지입니다. `layouts/main-timeline.json`은 이 컴퓨터의 Herdr `main`으로 만든 것이라, Herdr 업데이트로 `main`이 바뀌면 `node scripts/reference-layout.mjs`로 다시 만들어 커밋하세요.

Herdr mod의 에디터용 타입(`gpui-kit.d.ts`)은 커밋하지 않습니다. Herdr가 mod를 불러올 때마다 실행 중인 버전에 맞춰 그 폴더에 새로 씁니다.
`herdr-app check herdr/timeline/mods/agent-timeline`을 실행하면 이 리포 폴더에 생깁니다.

## 라이선스

[MIT](LICENSE)
