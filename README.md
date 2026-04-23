# Discord MCP Server

Claude Code / Claude Desktop에서 자연어로 디스코드 서버를 관리할 수 있는 MCP 서버.
"채널 정리해줘", "방장 역할 만들어서 누구누구한테 줘" 같은 요청을 Claude가 도구 호출로 실행한다.

---

## 전제

- Node.js 18+
- Discord Developer Portal의 봇 토큰 (봇이 대상 서버에 초대되어 있어야 함)
  - Privileged Gateway Intents: **SERVER MEMBERS INTENT** 활성화
  - Bot Permissions: Administrator (또는 Manage Roles, Manage Channels, Kick/Ban Members, Manage Messages)

---

## 설치

### 1. 클론 + 빌드

```bash
git clone https://github.com/TASKKILLNAME/discord-mcp-server.git
cd discord-mcp-server
npm install
npm run build
```

### 2. Claude Code에 연결

홈 디렉터리의 `~/.mcp.json`에 서버를 등록한다 (Claude Code는 이 파일에서 MCP 서버 목록을 읽어온다).

`.mcp.json.example`을 참고해 아래처럼 입력:

**Mac**:
```json
{
  "mcpServers": {
    "discord": {
      "command": "node",
      "args": ["/Users/사용자이름/Desktop/discord-mcp-server/build/index.js"],
      "env": {
        "DISCORD_BOT_TOKEN": "<토큰>",
        "DISCORD_GUILD_ID": "<서버 ID>"
      }
    }
  }
}
```

**Windows**:
```json
{
  "mcpServers": {
    "discord": {
      "command": "node",
      "args": ["C:/Users/사용자이름/Desktop/discord-mcp-server/build/index.js"],
      "env": {
        "DISCORD_BOT_TOKEN": "<토큰>",
        "DISCORD_GUILD_ID": "<서버 ID>"
      }
    }
  }
}
```

> 경로는 **절대경로**, Windows도 슬래시(`/`) 권장. 토큰과 길드 ID는 Developer Portal + 디스코드 서버 우클릭 → "ID 복사"로 얻는다.

### 3. Claude Code 재시작

Claude Code를 완전히 종료 후 재실행하면 `mcp__discord__*` 도구들이 자동으로 뜬다.

---

## 도구 목록 (19개)

| 도구 | 설명 |
|------|------|
| `server_info` | 서버 기본 정보 조회 |
| `list_roles` | 전체 역할 + 멤버 수 조회 |
| `create_role` | 역할 생성 |
| `delete_role` | 역할 삭제 |
| `edit_role` | 역할 수정 |
| `assign_role` | 멤버에게 역할 부여 |
| `remove_role` | 멤버에게서 역할 제거 |
| `list_channels` | 카테고리별 채널 목록 |
| `create_channel` | 단일 채널 생성 |
| `delete_channel` | 채널 삭제 |
| `create_channel_set` | 카테고리+채널 세트 일괄 생성 |
| `list_members` | 멤버 목록 (역할 필터 가능) |
| `kick_member` | 멤버 추방 |
| `ban_member` | 멤버 차단 |
| `timeout_member` | 멤버 타임아웃 |
| `send_message` | 채널에 메시지 전송 |
| `send_embed` | 채널에 임베드 전송 |
| `purge_messages` | 메시지 일괄 삭제 |
| `set_slowmode` | 슬로우모드 설정/해제 |

---

## 주의

- `.mcp.json`은 **절대 커밋하지 않는다** — 토큰이 노출됨. 이 repo의 `.gitignore`에 포함돼 있음.
- 두 머신에서 같은 봇 토큰으로 동시 접속해도 MCP 서버는 여러 인스턴스가 뜰 수 있지만 REST API rate-limit을 공유한다 — 한쪽에서만 쓰는 게 안전.
