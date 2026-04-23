import dotenv from "dotenv";
dotenv.config();

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  Client,
  GatewayIntentBits,
  ChannelType,
  EmbedBuilder,
  type Guild,
  type TextChannel,
} from "discord.js";
import { z } from "zod";

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN!;
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID!;

if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) {
  console.error("❌ DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are required in .env");
  process.exit(1);
}

// ── Discord Client ──────────────────────────────────────────────
const discord = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
  ],
});

let guild: Guild;

// ── Helpers ─────────────────────────────────────────────────────
function ok(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

function err(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true as const };
}

function findChannel(name: string) {
  const lower = name.toLowerCase();
  return guild.channels.cache.find(
    (c) => c.name.toLowerCase() === lower
  );
}

function findRole(name: string) {
  const lower = name.toLowerCase();
  return guild.roles.cache.find(
    (r) => r.name.toLowerCase() === lower
  );
}

async function findMember(username: string) {
  await guild.members.fetch();
  const lower = username.toLowerCase();
  return guild.members.cache.find(
    (m) =>
      m.user.username.toLowerCase() === lower ||
      (m.displayName && m.displayName.toLowerCase() === lower)
  );
}

// ── MCP Server ──────────────────────────────────────────────────
const server = new McpServer({
  name: "discord-mcp-server",
  version: "1.0.0",
});

// ────────────────────────────────────────────────────────────────
// 서버 정보
// ────────────────────────────────────────────────────────────────
server.registerTool(
  "server_info",
  {
    title: "서버 정보 조회",
    description: "디스코드 서버의 기본 정보를 조회합니다.",
    inputSchema: {},
  },
  async () => {
    const g = guild;
    const info = {
      name: g.name,
      id: g.id,
      owner: (await g.fetchOwner()).user.tag,
      memberCount: g.memberCount,
      channelCount: g.channels.cache.size,
      roleCount: g.roles.cache.size,
      createdAt: g.createdAt.toISOString(),
      boostLevel: g.premiumTier,
      boostCount: g.premiumSubscriptionCount,
      icon: g.iconURL(),
    };
    return ok(JSON.stringify(info, null, 2));
  }
);

// ────────────────────────────────────────────────────────────────
// 역할 관리
// ────────────────────────────────────────────────────────────────
server.registerTool(
  "list_roles",
  {
    title: "역할 목록 조회",
    description: "서버의 전체 역할과 각 역할의 멤버 수를 조회합니다.",
    inputSchema: {},
  },
  async () => {
    const roles = guild.roles.cache
      .sort((a, b) => b.position - a.position)
      .map((r) => ({
        name: r.name,
        color: r.hexColor,
        members: r.members.size,
        mentionable: r.mentionable,
        hoist: r.hoist,
        position: r.position,
      }));
    return ok(JSON.stringify(roles, null, 2));
  }
);

server.registerTool(
  "create_role",
  {
    title: "역할 생성",
    description: "새로운 역할을 생성합니다.",
    inputSchema: {
      name: z.string().describe("역할 이름"),
      color: z.string().optional().describe("색상 hex (예: #ff0000)"),
      mentionable: z.boolean().optional().describe("멘션 가능 여부"),
      hoist: z.boolean().optional().describe("멤버 목록에서 분리 표시 여부"),
    },
  },
  async ({ name, color, mentionable, hoist }) => {
    try {
      const role = await guild.roles.create({
        name,
        color: color as `#${string}` | undefined,
        mentionable: mentionable ?? false,
        hoist: hoist ?? false,
      });
      return ok(`✅ 역할 "${role.name}" 생성 완료 (ID: ${role.id})`);
    } catch (e: any) {
      return err(`❌ 역할 생성 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "delete_role",
  {
    title: "역할 삭제",
    description: "기존 역할을 삭제합니다.",
    inputSchema: {
      role_name: z.string().describe("삭제할 역할 이름"),
    },
  },
  async ({ role_name }) => {
    const role = findRole(role_name);
    if (!role) return err(`❌ "${role_name}" 역할을 찾을 수 없습니다.`);
    if (!role.editable) return err(`❌ 봇이 "${role.name}" 역할을 삭제할 권한이 없습니다.`);
    try {
      await role.delete();
      return ok(`✅ 역할 "${role_name}" 삭제 완료`);
    } catch (e: any) {
      return err(`❌ 역할 삭제 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "edit_role",
  {
    title: "역할 수정",
    description: "기존 역할의 속성을 수정합니다.",
    inputSchema: {
      role_name: z.string().describe("수정할 역할 이름"),
      new_name: z.string().optional().describe("새 역할 이름"),
      color: z.string().optional().describe("새 색상 hex"),
      mentionable: z.boolean().optional().describe("멘션 가능 여부"),
      hoist: z.boolean().optional().describe("분리 표시 여부"),
    },
  },
  async ({ role_name, new_name, color, mentionable, hoist }) => {
    const role = findRole(role_name);
    if (!role) return err(`❌ "${role_name}" 역할을 찾을 수 없습니다.`);
    if (!role.editable) return err(`❌ 봇이 "${role.name}" 역할을 수정할 권한이 없습니다.`);
    try {
      const opts: any = {};
      if (new_name !== undefined) opts.name = new_name;
      if (color !== undefined) opts.color = color as `#${string}`;
      if (mentionable !== undefined) opts.mentionable = mentionable;
      if (hoist !== undefined) opts.hoist = hoist;
      await role.edit(opts);
      return ok(`✅ 역할 "${role_name}" 수정 완료`);
    } catch (e: any) {
      return err(`❌ 역할 수정 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "assign_role",
  {
    title: "역할 부여",
    description: "멤버에게 역할을 부여합니다.",
    inputSchema: {
      username: z.string().describe("멤버 사용자명 또는 표시 이름"),
      role_name: z.string().describe("부여할 역할 이름"),
    },
  },
  async ({ username, role_name }) => {
    const member = await findMember(username);
    if (!member) return err(`❌ "${username}" 멤버를 찾을 수 없습니다.`);
    const role = findRole(role_name);
    if (!role) return err(`❌ "${role_name}" 역할을 찾을 수 없습니다.`);
    if (!role.editable) return err(`❌ 봇이 "${role.name}" 역할을 부여할 권한이 없습니다.`);
    try {
      await member.roles.add(role);
      return ok(`✅ ${member.displayName}에게 "${role.name}" 역할 부여 완료`);
    } catch (e: any) {
      return err(`❌ 역할 부여 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "remove_role",
  {
    title: "역할 제거",
    description: "멤버에게서 역할을 제거합니다.",
    inputSchema: {
      username: z.string().describe("멤버 사용자명 또는 표시 이름"),
      role_name: z.string().describe("제거할 역할 이름"),
    },
  },
  async ({ username, role_name }) => {
    const member = await findMember(username);
    if (!member) return err(`❌ "${username}" 멤버를 찾을 수 없습니다.`);
    const role = findRole(role_name);
    if (!role) return err(`❌ "${role_name}" 역할을 찾을 수 없습니다.`);
    if (!role.editable) return err(`❌ 봇이 "${role.name}" 역할을 제거할 권한이 없습니다.`);
    try {
      await member.roles.remove(role);
      return ok(`✅ ${member.displayName}에게서 "${role.name}" 역할 제거 완료`);
    } catch (e: any) {
      return err(`❌ 역할 제거 실패: ${e.message}`);
    }
  }
);

// ────────────────────────────────────────────────────────────────
// 채널 관리
// ────────────────────────────────────────────────────────────────
server.registerTool(
  "list_channels",
  {
    title: "채널 목록 조회",
    description: "카테고리별 채널 목록을 조회합니다.",
    inputSchema: {},
  },
  async () => {
    const categories = guild.channels.cache
      .filter((c) => c.type === ChannelType.GuildCategory)
      .sort((a, b) => (a as any).position - (b as any).position);

    const result: any[] = [];

    for (const [, cat] of categories) {
      const children = guild.channels.cache
        .filter((c) => c.parentId === cat.id)
        .sort((a, b) => (a as any).position - (b as any).position)
        .map((c) => ({
          name: c.name,
          type: c.type === ChannelType.GuildVoice ? "voice" : "text",
          id: c.id,
        }));
      result.push({ category: cat.name, channels: children });
    }

    const uncategorized = guild.channels.cache
      .filter(
        (c) =>
          !c.parentId &&
          c.type !== ChannelType.GuildCategory
      )
      .sort((a, b) => (a as any).position - (b as any).position)
      .map((c) => ({
        name: c.name,
        type: c.type === ChannelType.GuildVoice ? "voice" : "text",
        id: c.id,
      }));
    if (uncategorized.length > 0) {
      result.push({ category: "(카테고리 없음)", channels: uncategorized });
    }

    return ok(JSON.stringify(result, null, 2));
  }
);

server.registerTool(
  "create_channel",
  {
    title: "채널 생성",
    description: "단일 채널을 생성합니다.",
    inputSchema: {
      name: z.string().describe("채널 이름"),
      type: z.enum(["text", "voice", "category"]).describe("채널 유형"),
      category: z.string().optional().describe("소속 카테고리 이름"),
      topic: z.string().optional().describe("채널 주제 (텍스트 채널만)"),
    },
  },
  async ({ name, type, category, topic }) => {
    const typeMap = {
      text: ChannelType.GuildText,
      voice: ChannelType.GuildVoice,
      category: ChannelType.GuildCategory,
    };
    const opts: any = { name, type: typeMap[type] };
    if (category) {
      const cat = guild.channels.cache.find(
        (c) =>
          c.type === ChannelType.GuildCategory &&
          c.name.toLowerCase() === category.toLowerCase()
      );
      if (!cat) return err(`❌ "${category}" 카테고리를 찾을 수 없습니다.`);
      opts.parent = cat.id;
    }
    if (topic && type === "text") opts.topic = topic;
    try {
      const ch = await guild.channels.create(opts);
      return ok(`✅ ${type} 채널 "${ch.name}" 생성 완료 (ID: ${ch.id})`);
    } catch (e: any) {
      return err(`❌ 채널 생성 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "delete_channel",
  {
    title: "채널 삭제",
    description: "채널을 삭제합니다.",
    inputSchema: {
      channel_name: z.string().describe("삭제할 채널 이름"),
    },
  },
  async ({ channel_name }) => {
    const ch = findChannel(channel_name);
    if (!ch) return err(`❌ "${channel_name}" 채널을 찾을 수 없습니다.`);
    if (!(ch as any).deletable) return err(`❌ 봇이 "${ch.name}" 채널을 삭제할 권한이 없습니다.`);
    try {
      await ch.delete();
      return ok(`✅ 채널 "${channel_name}" 삭제 완료`);
    } catch (e: any) {
      return err(`❌ 채널 삭제 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "create_channel_set",
  {
    title: "채널 세트 일괄 생성",
    description: "카테고리와 하위 텍스트/음성 채널을 일괄 생성합니다.",
    inputSchema: {
      category_name: z.string().describe("카테고리 이름"),
      text_channels: z.array(z.string()).describe("텍스트 채널 이름 목록"),
      voice_channels: z.array(z.string()).optional().describe("음성 채널 이름 목록"),
    },
  },
  async ({ category_name, text_channels, voice_channels }) => {
    try {
      const cat = await guild.channels.create({
        name: category_name,
        type: ChannelType.GuildCategory,
      });
      const created: string[] = [`📁 ${cat.name} (카테고리)`];

      for (const name of text_channels) {
        const ch = await guild.channels.create({
          name,
          type: ChannelType.GuildText,
          parent: cat.id,
        });
        created.push(`💬 ${ch.name}`);
      }

      if (voice_channels) {
        for (const name of voice_channels) {
          const ch = await guild.channels.create({
            name,
            type: ChannelType.GuildVoice,
            parent: cat.id,
          });
          created.push(`🔊 ${ch.name}`);
        }
      }

      return ok(`✅ 채널 세트 생성 완료:\n${created.join("\n")}`);
    } catch (e: any) {
      return err(`❌ 채널 세트 생성 실패: ${e.message}`);
    }
  }
);

// ────────────────────────────────────────────────────────────────
// 멤버 관리
// ────────────────────────────────────────────────────────────────
server.registerTool(
  "list_members",
  {
    title: "멤버 목록 조회",
    description: "서버 멤버 목록을 조회합니다. 역할 필터 가능.",
    inputSchema: {
      role_filter: z.string().optional().describe("특정 역할을 가진 멤버만 필터"),
    },
  },
  async ({ role_filter }) => {
    await guild.members.fetch();
    let members = [...guild.members.cache.values()];

    if (role_filter) {
      const role = findRole(role_filter);
      if (!role) return err(`❌ "${role_filter}" 역할을 찾을 수 없습니다.`);
      members = members.filter((m) => m.roles.cache.has(role.id));
    }

    const list = members.map((m) => ({
      username: m.user.username,
      displayName: m.displayName,
      roles: m.roles.cache
        .filter((r) => r.name !== "@everyone")
        .map((r) => r.name),
      joinedAt: m.joinedAt?.toISOString(),
      bot: m.user.bot,
    }));

    return ok(JSON.stringify(list, null, 2));
  }
);

server.registerTool(
  "kick_member",
  {
    title: "멤버 추방",
    description: "멤버를 서버에서 추방합니다.",
    inputSchema: {
      username: z.string().describe("추방할 멤버 사용자명"),
      reason: z.string().optional().describe("추방 사유"),
    },
  },
  async ({ username, reason }) => {
    const member = await findMember(username);
    if (!member) return err(`❌ "${username}" 멤버를 찾을 수 없습니다.`);
    if (!member.kickable) return err(`❌ 봇이 "${member.displayName}"을 추방할 권한이 없습니다.`);
    try {
      await member.kick(reason);
      return ok(`✅ ${member.displayName} 추방 완료${reason ? ` (사유: ${reason})` : ""}`);
    } catch (e: any) {
      return err(`❌ 추방 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "ban_member",
  {
    title: "멤버 차단",
    description: "멤버를 서버에서 차단합니다.",
    inputSchema: {
      username: z.string().describe("차단할 멤버 사용자명"),
      reason: z.string().optional().describe("차단 사유"),
      delete_messages_days: z
        .number()
        .min(0)
        .max(7)
        .optional()
        .describe("메시지 삭제 일수 (0-7)"),
    },
  },
  async ({ username, reason, delete_messages_days }) => {
    const member = await findMember(username);
    if (!member) return err(`❌ "${username}" 멤버를 찾을 수 없습니다.`);
    if (!member.bannable) return err(`❌ 봇이 "${member.displayName}"을 차단할 권한이 없습니다.`);
    try {
      await member.ban({
        reason,
        deleteMessageSeconds: (delete_messages_days ?? 0) * 86400,
      });
      return ok(`✅ ${member.displayName} 차단 완료${reason ? ` (사유: ${reason})` : ""}`);
    } catch (e: any) {
      return err(`❌ 차단 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "timeout_member",
  {
    title: "멤버 타임아웃",
    description: "멤버에게 타임아웃을 부여합니다.",
    inputSchema: {
      username: z.string().describe("타임아웃할 멤버 사용자명"),
      duration_minutes: z
        .number()
        .min(1)
        .max(40320)
        .describe("타임아웃 시간 (분, 1~40320)"),
      reason: z.string().optional().describe("타임아웃 사유"),
    },
  },
  async ({ username, duration_minutes, reason }) => {
    const member = await findMember(username);
    if (!member) return err(`❌ "${username}" 멤버를 찾을 수 없습니다.`);
    if (!member.moderatable)
      return err(`❌ 봇이 "${member.displayName}"에게 타임아웃을 부여할 권한이 없습니다.`);
    try {
      await member.timeout(duration_minutes * 60 * 1000, reason);
      return ok(
        `✅ ${member.displayName} ${duration_minutes}분 타임아웃 완료${reason ? ` (사유: ${reason})` : ""}`
      );
    } catch (e: any) {
      return err(`❌ 타임아웃 실패: ${e.message}`);
    }
  }
);

// ────────────────────────────────────────────────────────────────
// 메시지
// ────────────────────────────────────────────────────────────────
server.registerTool(
  "send_message",
  {
    title: "메시지 전송",
    description: "채널에 텍스트 메시지를 전송합니다.",
    inputSchema: {
      channel_name: z.string().describe("채널 이름"),
      message: z.string().describe("전송할 메시지"),
    },
  },
  async ({ channel_name, message }) => {
    const ch = findChannel(channel_name);
    if (!ch) return err(`❌ "${channel_name}" 채널을 찾을 수 없습니다.`);
    if (!ch.isTextBased()) return err(`❌ "${channel_name}"은 텍스트 채널이 아닙니다.`);
    try {
      await (ch as TextChannel).send(message);
      return ok(`✅ "${channel_name}" 채널에 메시지 전송 완료`);
    } catch (e: any) {
      return err(`❌ 메시지 전송 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "send_embed",
  {
    title: "임베드 전송",
    description: "채널에 임베드 메시지를 전송합니다.",
    inputSchema: {
      channel_name: z.string().describe("채널 이름"),
      title: z.string().describe("임베드 제목"),
      description: z.string().describe("임베드 설명"),
      color: z.string().optional().describe("색상 hex (예: #0099ff)"),
    },
  },
  async ({ channel_name, title, description, color }) => {
    const ch = findChannel(channel_name);
    if (!ch) return err(`❌ "${channel_name}" 채널을 찾을 수 없습니다.`);
    if (!ch.isTextBased()) return err(`❌ "${channel_name}"은 텍스트 채널이 아닙니다.`);
    try {
      const embed = new EmbedBuilder()
        .setTitle(title)
        .setDescription(description)
        .setTimestamp();
      if (color) embed.setColor(color as `#${string}`);
      await (ch as TextChannel).send({ embeds: [embed] });
      return ok(`✅ "${channel_name}" 채널에 임베드 전송 완료`);
    } catch (e: any) {
      return err(`❌ 임베드 전송 실패: ${e.message}`);
    }
  }
);

server.registerTool(
  "purge_messages",
  {
    title: "메시지 일괄 삭제",
    description: "채널의 메시지를 일괄 삭제합니다 (14일 이내만 가능).",
    inputSchema: {
      channel_name: z.string().describe("채널 이름"),
      count: z.number().min(1).max(100).describe("삭제할 메시지 수 (1-100)"),
    },
  },
  async ({ channel_name, count }) => {
    const ch = findChannel(channel_name);
    if (!ch) return err(`❌ "${channel_name}" 채널을 찾을 수 없습니다.`);
    if (!ch.isTextBased()) return err(`❌ "${channel_name}"은 텍스트 채널이 아닙니다.`);
    try {
      const deleted = await (ch as TextChannel).bulkDelete(count, true);
      return ok(`✅ "${channel_name}" 채널에서 ${deleted.size}개 메시지 삭제 완료`);
    } catch (e: any) {
      return err(`❌ 메시지 삭제 실패: ${e.message}`);
    }
  }
);

// ────────────────────────────────────────────────────────────────
// 설정
// ────────────────────────────────────────────────────────────────
server.registerTool(
  "set_slowmode",
  {
    title: "슬로우모드 설정",
    description: "채널의 슬로우모드를 설정하거나 해제합니다.",
    inputSchema: {
      channel_name: z.string().describe("채널 이름"),
      seconds: z
        .number()
        .min(0)
        .max(21600)
        .describe("슬로우모드 초 (0=해제, 최대 21600)"),
    },
  },
  async ({ channel_name, seconds }) => {
    const ch = findChannel(channel_name);
    if (!ch) return err(`❌ "${channel_name}" 채널을 찾을 수 없습니다.`);
    if (ch.type !== ChannelType.GuildText)
      return err(`❌ "${channel_name}"은 텍스트 채널이 아닙니다.`);
    try {
      await (ch as TextChannel).setRateLimitPerUser(seconds);
      return ok(
        seconds === 0
          ? `✅ "${channel_name}" 슬로우모드 해제 완료`
          : `✅ "${channel_name}" 슬로우모드 ${seconds}초 설정 완료`
      );
    } catch (e: any) {
      return err(`❌ 슬로우모드 설정 실패: ${e.message}`);
    }
  }
);

// ── Bootstrap ───────────────────────────────────────────────────
async function main() {
  console.error("🔌 Discord 로그인 중...");
  await discord.login(DISCORD_BOT_TOKEN);
  console.error(`✅ Discord 로그인 완료: ${discord.user?.tag}`);

  const fetched = await discord.guilds.fetch(DISCORD_GUILD_ID);
  guild = await fetched.fetch();
  console.error(`✅ 길드 로드 완료: ${guild.name} (${guild.memberCount}명)`);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("✅ MCP 서버 시작 완료 (stdio)");
}

main().catch((e) => {
  console.error("❌ 시작 실패:", e);
  process.exit(1);
});
