require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  REST,
  Routes,
} = require("discord.js");
const Bloxlink = require("bloxlink-api-sdk");
// ======================================================
// CONFIGURAÇÕES
// ======================================================
const TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const BLOXLINK_API_KEY = process.env.BLOXLINK_API_KEY;
const COR = 0x8E44AD; // Roxo padrão das embeds
const TEMPO_VERIFICACAO = 5 * 60 * 1000;
const INTERVALO_VERIFICACAO = 10 * 1000;
const TEMPO_PERGUNTA = 10 * 60 * 1000;
const TEMPO_FECHAMENTO = 10 * 1000;
const REACAO_INICIO = "🟣";
const MIN_CARACTERES_HISTORIA = 300;
const CARGO_NAO_VERIFICADO_ID = "1579942530429227229";
const CARGOS_APROVACAO_IDS = [
  "1535088890560651354",
  "1516141470426599424",
];
if (!TOKEN || !GUILD_ID || !BLOXLINK_API_KEY) {
  console.error("ERRO: confira as variáveis do arquivo .env.");
  process.exit(1);
}
// ======================================================
// CLIENTE DISCORD E BLOXLINK
// ======================================================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.Reaction,
  ],
});
const bloxlink = new Bloxlink.GuildAPIClient({
  apiKey: BLOXLINK_API_KEY,
  guildId: GUILD_ID,
});
// ======================================================
// ARMAZENAMENTO
// ======================================================
const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "whitelist-data.json");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
function carregarDados() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    }
  } catch (error) {
    console.error("Erro ao carregar dados:", error);
  }
  return { config: {}, sessions: {} };
}
const dados = carregarDados();
if (!dados.config) dados.config = {};
if (!dados.sessions) dados.sessions = {};
function salvarDados() {
  try {
    fs.writeFileSync(
      DATA_FILE,
      JSON.stringify(dados, null, 2),
      "utf8"
    );
  } catch (error) {
    console.error("Erro ao salvar dados:", error);
  }
}
const verificacoesAtivas = new Set();
const questionariosAtivos = new Set();
const decisoesAtivas = new Set();
// ======================================================
// ARMAZENAMENTO INDEPENDENTE DOS TICKETS GERAIS
// ======================================================
const TICKETS_DATA_FILE = path.join(DATA_DIR, "tickets-data.json");
function carregarDadosTickets() {
  try {
    if (fs.existsSync(TICKETS_DATA_FILE)) {
      const salvo = JSON.parse(fs.readFileSync(TICKETS_DATA_FILE, "utf8"));
      return {
        configs: salvo.configs || {},
        guilds: salvo.guilds || {},
        tickets: salvo.tickets || {},
      };
    }
  } catch (error) {
    console.error("Erro ao carregar dados dos tickets:", error);
  }
  return { configs: {}, guilds: {}, tickets: {} };
}
const dadosTickets = carregarDadosTickets();
function salvarDadosTickets() {
  try {
    fs.writeFileSync(TICKETS_DATA_FILE, JSON.stringify(dadosTickets, null, 2), "utf8");
  } catch (error) {
    console.error("Erro ao salvar dados dos tickets:", error);
  }
}
const aberturasTicketAtivas = new Set();
const criacaoTicketsPorGuild = new Set();
const COOLDOWN_NOTIFICACAO = 5 * 60 * 1000;
const CATEGORIAS_TICKETS = [
  { value: "denuncias", label: "Denunciar Player", description: "Denuncie jogadores que descumpriram as regras.", emoji: "🛡️", title: "Denúncias" },
  { value: "duvidas", label: "Dúvidas", description: "Tire dúvidas sobre a cidade e suas regras.", emoji: "❓", title: "Dúvidas" },
  { value: "reclamacoes", label: "Reclamações", description: "Registre reclamações sobre situações da cidade.", emoji: "📢", title: "Reclamações" },
  { value: "solicitacoes", label: "Solicitações", description: "Solicite algo à equipe da Baixada Paulista.", emoji: "📩", title: "Solicitações" },
  { value: "faccoes", label: "Facções e Corporações", description: "Assuntos relacionados a facções e corporações.", emoji: "🛠️", title: "Facções e Corporações" },
  { value: "outros", label: "Outros", description: "Outros assuntos que não se encaixam nas categorias.", emoji: "📌", title: "Outros" },
];
function obterDadosGuildTickets(guildId) {
  if (!dadosTickets.guilds[guildId]) {
    dadosTickets.guilds[guildId] = { contador: 0, avaliacoes: [] };
  }
  if (!Array.isArray(dadosTickets.guilds[guildId].avaliacoes)) {
    dadosTickets.guilds[guildId].avaliacoes = [];
  }
  return dadosTickets.guilds[guildId];
}
function obterConfigTickets(guildId) {
  return dadosTickets.configs[guildId] || null;
}
function obterCargosStaffTickets(guildId) {
  const configTickets = obterConfigTickets(guildId);
  const cargosConfigurados = Array.isArray(configTickets?.cargosStaffIds)
    ? configTickets.cargosStaffIds
    : [configTickets?.cargoStaffId].filter(Boolean);
  // Tickets gerais usam somente os cargos configurados no próprio sistema de tickets.
  // O cargo da whitelist não é incluído nem mencionado automaticamente.
  return [...new Set(cargosConfigurados.filter(Boolean))];
}
function membroEhStaffTickets(member, guildId) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return obterCargosStaffTickets(guildId).some((cargoId) => member.roles.cache.has(cargoId));
}
function criarBotoesTicket(channelId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ct_close_${channelId}`).setLabel("Fechar Ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`ct_claim_${channelId}`).setLabel("Assumir Ticket").setEmoji("🙋‍♂️").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`ct_notify_${channelId}`).setLabel("Notificar Player").setEmoji("🔔").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`ct_add_${channelId}`).setLabel("Adicionar Membro").setEmoji("➕").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`ct_remove_${channelId}`).setLabel("Tirar Membro").setEmoji("➖").setStyle(ButtonStyle.Secondary)
  );
}
async function localizarTicketAberto(guild, userId) {
  const salvo = Object.entries(dadosTickets.tickets).find(([channelId, ticket]) =>
    ticket.guildId === guild.id && ticket.ownerId === userId && ticket.status === "open"
  );
  if (salvo) {
    const channel = await guild.channels.fetch(salvo[0]).catch(() => null);
    if (channel) return channel;
    dadosTickets.tickets[salvo[0]].status = "closed";
    salvarDadosTickets();
  }
  await guild.channels.fetch();
  const channel = guild.channels.cache.find((item) =>
    item.type === ChannelType.GuildText && item.topic?.startsWith(`central-ticket|`) &&
    item.topic.split("|")[2] === userId && item.topic.split("|")[4] === "open"
  );
  if (channel) {
    const parts = channel.topic.split("|");
    const number = Number(parts[1]);
    const category = CATEGORIAS_TICKETS.find((c) => c.value === parts[3]);
    dadosTickets.tickets[channel.id] = {
      guildId: guild.id, ownerId: userId, number, category: parts[3],
      categoryTitle: category?.title || "Outros", status: "open",
      openedAt: Date.now(), claimedBy: null, lastNotifiedAt: 0, addedMembers: [],
    };
    const state = obterDadosGuildTickets(guild.id);
    state.contador = Math.max(state.contador, number || 0);
    salvarDadosTickets();
  }
  return channel || null;
}
async function criarTicketGeral(guild, user, categoryValue, motivo) {
  if (aberturasTicketAtivas.has(`${guild.id}:${user.id}`)) {
    return { channel: await localizarTicketAberto(guild, user.id), created: false, busy: true };
  }
  aberturasTicketAtivas.add(`${guild.id}:${user.id}`);
  try {
    while (criacaoTicketsPorGuild.has(guild.id)) await sleep(100);
    criacaoTicketsPorGuild.add(guild.id);
    const existente = await localizarTicketAberto(guild, user.id);
    if (existente) return { channel: existente, created: false };
    const config = obterConfigTickets(guild.id);
    const cargosStaffIds = obterCargosStaffTickets(guild.id).filter((id) => guild.roles.cache.has(id));
    if (!cargosStaffIds.length || !config?.categoriaId) {
      throw new Error("O sistema de tickets ainda não foi configurado. Peça a um administrador para usar /configurar-tickets.");
    }
    const category = CATEGORIAS_TICKETS.find((c) => c.value === categoryValue) || CATEGORIAS_TICKETS.at(-1);
    const state = obterDadosGuildTickets(guild.id);
    const number = state.contador + 1;
    const padded = String(number).padStart(3, "0");
    const slug = category.value;
    const channel = await guild.channels.create({
      name: `ticket-${padded}-${slug}`.slice(0, 100),
      type: ChannelType.GuildText,
      parent: config.categoriaId,
      topic: `central-ticket|${number}|${user.id}|${category.value}|open`,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
        ...cargosStaffIds.map((cargoId) => ({ id: cargoId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] })),
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.EmbedLinks] },
      ],
    });
    state.contador = number;
    dadosTickets.tickets[channel.id] = {
      guildId: guild.id, ownerId: user.id, number, category: category.value,
      categoryTitle: category.title, status: "open", openedAt: Date.now(),
      claimedBy: null, lastNotifiedAt: 0, addedMembers: [], motivo,
    };
    salvarDadosTickets();
    const embed = criarEmbed(
      `Ticket #${padded}: ${category.title}`,
      [
        `Olá! **<@${user.id}>**, seja bem-vindo ao seu atendimento na **Baixada Paulista**.`,
        "Nossa equipe foi notificada e atenderá você assim que possível.",
        "",
        "**Para agilizar seu atendimento, informe:**",
        "• Seu nome dentro da cidade:",
        "• Motivo do atendimento:",
        "• Descrição detalhada do ocorrido:",
        "• Provas (se houver):",
        "",
        "Aguarde um membro da equipe. Evite enviar mensagens repetidas.",
        "",
        "**Baixada Paulista | Aguarde o Staff.**",
        "",
        "**Como podemos ajudar?**",
        `> ${motivo}`,
      ].join("\n")
    );
    await channel.send({
      content: `<@${user.id}> ${cargosStaffIds.map((id) => `<@&${id}>`).join(" ")}`,
      embeds: [embed],
      components: [criarBotoesTicket(channel.id)],
      allowedMentions: { users: [user.id], roles: cargosStaffIds },
    });
    return { channel, created: true };
  } finally {
    criacaoTicketsPorGuild.delete(guild.id);
    aberturasTicketAtivas.delete(`${guild.id}:${user.id}`);
  }
}
function extrairIdUsuario(valor) {
  const match = String(valor || "").match(/\d{17,20}/);
  return match ? match[0] : null;
}
async function verificarStaffInteracao(interaction) {
  const member = await interaction.guild.members.fetch(interaction.user.id);
  return membroEhStaffTickets(member, interaction.guildId);
}
async function fecharTicketGeral(interaction, ticket) {
  ticket.status = "closed";
  ticket.closedAt = Date.now();
  ticket.closedBy = interaction.user.id;
  ticket.responsibleStaffId = ticket.claimedBy || interaction.user.id;
  salvarDadosTickets();
  const channel = interaction.channel;
  const channelId = channel.id;
  const ownerId = ticket.ownerId;
  await channel.permissionOverwrites.edit(ownerId, {
    ViewChannel: false,
    SendMessages: false,
  }).catch(() => {});
  await channel.setName(`fechado-${String(ticket.number).padStart(3, "0")}`.slice(0, 100)).catch(() => {});
  await channel.setTopic(`central-ticket|${ticket.number}|${ownerId}|${ticket.category}|closed`).catch(() => {});
  const responsavel = ticket.responsibleStaffId ? `<@${ticket.responsibleStaffId}>` : "Não informado";
  const resumoTicket = [
    `**Jogador:** <@${ownerId}>`,
    `**Ticket:** #${String(ticket.number).padStart(3, "0")}`,
    `**Categoria:** ${ticket.categoryTitle || "Não informada"}`,
    `**Staff responsável:** ${responsavel}`,
    `**Fechado por:** <@${interaction.user.id}>`,
    `**Motivo informado:** ${ticket.motivo || "Não informado"}`,
    `**Data de abertura:** <t:${Math.floor((ticket.openedAt || Date.now()) / 1000)}:F>`,
    `**Data de encerramento:** <t:${Math.floor(ticket.closedAt / 1000)}:F>`,
  ].join("\n");
  await channel.send({
    embeds: [criarEmbed("🔒 ATENDIMENTO ENCERRADO", `Este ticket foi fechado por <@${interaction.user.id}>. O canal será excluído permanentemente em **10 segundos**.\n\n${resumoTicket}`)],
  }).catch((error) => console.error("Erro ao enviar aviso de encerramento:", error));
  const config = obterConfigTickets(ticket.guildId);
  const canalLogs = config?.canalLogsId
    ? await interaction.guild.channels.fetch(config.canalLogsId).catch(() => null)
    : null;
  if (canalLogs?.isTextBased()) {
    await canalLogs.send({ embeds: [criarEmbed(`📁 REGISTRO DE ENCERRAMENTO • TICKET #${String(ticket.number).padStart(3, "0")}`, resumoTicket)] }).catch((error) => console.error("Erro ao enviar log de encerramento:", error));
  }
  const member = await interaction.guild.members.fetch(ownerId).catch(() => null);
  let dmEnviada = false;
  if (member) {
    const ratingRow = new ActionRowBuilder().addComponents(
      ...[1, 2, 3, 4, 5].map((rating) => new ButtonBuilder()
        .setCustomId(`ct_rate_${channelId}_${rating}`)
        .setLabel(`${rating}⭐`)
        .setStyle(rating <= 2 ? ButtonStyle.Danger : rating === 3 ? ButtonStyle.Secondary : ButtonStyle.Success))
    );
    dmEnviada = await member.send({
      content: `<@${ownerId}>`,
      embeds: [criarEmbed("🔒 REGISTRO DO SEU ATENDIMENTO", `${resumoTicket}\n\n━━━━━━━━━━━━━━━━━━━━\n\n⭐ **AVALIE SEU ATENDIMENTO**\nComo foi sua experiência na **Baixada Paulista**? Escolha uma nota de **1 a 5 estrelas**. Você também poderá deixar um comentário opcional.\n\nEste canal será excluído permanentemente em **10 segundos**.`)],
      components: [ratingRow],
      allowedMentions: { users: [ownerId] },
    }).then(() => true).catch(() => false);
  }
  await interaction.reply({
    content: `🔒 Ticket fechado. ${dmEnviada ? "O jogador recebeu o registro e a avaliação por DM." : "Não foi possível enviar a DM do jogador."}${canalLogs?.isTextBased() ? " O registro também foi enviado ao canal de logs." : " Configure /configurar-logs-tickets para registrar os encerramentos."}\n🗑️ O canal será excluído permanentemente em **10 segundos**.`,
    flags: MessageFlags.Ephemeral,
  });
  // Mesmo comportamento da whitelist: exclusão real do canal após 10 segundos.
  await sleep(TEMPO_FECHAMENTO);
  const canalParaExcluir = await interaction.guild.channels.fetch(channelId).catch(() => null);
  if (canalParaExcluir) {
    const botMember = await interaction.guild.members.fetchMe().catch(() => null);
    const permissoes = botMember ? canalParaExcluir.permissionsFor(botMember) : null;
    if (!permissoes?.has(PermissionFlagsBits.ManageChannels)) {
      console.error(`Não foi possível excluir o ticket ${channelId}: o bot não possui Gerenciar Canais.`);
      return;
    }
    await canalParaExcluir.delete("Ticket geral encerrado; exclusão automática após 10 segundos.")
      .catch((error) => console.error(`Erro ao excluir o ticket ${channelId}:`, error));
  }
}
// ======================================================
// FUNÇÕES GERAIS
// ======================================================
const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));
function criarEmbed(titulo, descricao) {
  return new EmbedBuilder()
    .setColor(COR)
    .setTitle(titulo)
    .setDescription(descricao)
    .setFooter({
      text: "BAIXADA PAULISTA • feito por: contotantos",
    })
    .setTimestamp();
}
function embaralhar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}
// ======================================================
// PERGUNTAS DA WHITELIST
// ======================================================
const PERGUNTAS = [
  {
    pergunta: "O que significa Roleplay?",
    correta:
      "Interpretar um personagem e simular situações da vida real dentro do jogo.",
    erradas: [
      "Jogar livremente, sem interpretar um personagem ou respeitar regras.",
      "Competir para conseguir o maior número de eliminações possível.",
    ],
  },
  {
    pergunta: "O que significa Anti-RP?",
    correta:
      "Agir de forma contrária às regras e quebrar a interpretação na cidade.",
    erradas: [
      "Interpretar corretamente o personagem durante uma situação.",
      "Respeitar as regras e as decisões tomadas dentro do RP.",
    ],
  },
  {
    pergunta: "O que significa CL (Combat Logging)?",
    correta:
      "Sair do jogo durante uma ação para evitar consequências, como perder itens ou morrer.",
    erradas: [
      "Desconectar do jogo somente depois de finalizar todas as ações.",
      "Registrar uma ocorrência para a equipe de moderação.",
    ],
  },
  {
    pergunta: "O que significa TK (Team Kill)?",
    correta: "Matar um integrante da própria equipe.",
    erradas: [
      "Matar um jogador de outra equipe durante uma ação autorizada.",
      "Ser eliminado por um integrante da equipe adversária.",
    ],
  },
  {
    pergunta: "O que significa RDM?",
    correta:
      "Matar outro jogador sem um motivo válido dentro do Roleplay.",
    erradas: [
      "Participar de uma ação com motivo e desenvolvimento de RP.",
      "Prender um jogador após uma abordagem policial.",
    ],
  },
  {
    pergunta: "O que significa VDM?",
    correta:
      "Usar um veículo para atropelar ou matar intencionalmente outro jogador.",
    erradas: [
      "Utilizar um veículo apenas como meio de transporte.",
      "Bater acidentalmente em um veículo durante uma perseguição.",
    ],
  },
  {
    pergunta: "O que significa SK (Spawn Kill)?",
    correta:
      "Matar um jogador no momento em que ele aparece ou nasce no jogo.",
    erradas: [
      "Aguardar um jogador terminar de carregar antes de iniciar uma interação.",
      "Eliminar um adversário durante uma ação válida e já iniciada.",
    ],
  },
  {
    pergunta:
      "Você presencia um staff abusando do poder, usando God para matar jogadores. O que faz?",
    correta:
      "Gravo a situação, abro um ticket e denuncio à equipe, informando o nome do staff.",
    erradas: [
      "Ignoro o ocorrido e continuo meu Roleplay normalmente.",
      "Discuto com o staff e vou embora sem registrar a situação.",
    ],
  },
  {
    pergunta:
      "Você está fugindo da polícia e seu veículo capota. Qual é sua reação?",
    correta:
      "Faço o Roleplay de ferimentos e interpreto as consequências do acidente.",
    erradas: [
      "Saio correndo a pé como se o acidente não tivesse acontecido.",
      "Ataco ou mato o policial apenas para evitar a prisão.",
    ],
  },
  {
    pergunta:
      "Você é staff e encontra um amigo iniciante na cidade. O que faz?",
    correta:
      "Apresento a cidade e explico como participar do Roleplay, sempre respeitando as regras.",
    erradas: [
      "Entrego armas ou vantagens ao meu amigo discretamente.",
      "Uso meus poderes para causar confusão na cidade com ele.",
    ],
  },
  {
    pergunta:
      "Você descobre um bug na cidade que pode trazer vantagens. O que faz?",
    correta:
      "Informo o bug no canal destinado a reportar problemas, sem explorá-lo.",
    erradas: [
      "Aproveito o bug até que a equipe perceba e corrija.",
      "Guardo a informação e não aviso ninguém.",
    ],
  },
];
// ======================================================
// COMANDOS
// ======================================================
const comandoPainel = new SlashCommandBuilder()
  .setName("painel-whitelist")
  .setDescription(
    "Publica o painel oficial de whitelist da Baixada Paulista."
  );
const comandoConfigurar = new SlashCommandBuilder()
  .setName("configurar-whitelist")
  .setDescription(
    "Configura os canais e cargos do sistema de whitelist."
  )
  .setDefaultMemberPermissions(
    PermissionFlagsBits.Administrator
  )
  .addChannelOption((option) =>
    option
      .setName("canal_staff")
      .setDescription("Canal privado de análise.")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true)
  )
  .addChannelOption((option) =>
    option
      .setName("canal_resultados")
      .setDescription("Canal de resultados.")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true)
  )
  .addRoleOption((option) =>
    option
      .setName("cargo_staff")
      .setDescription("Cargo autorizado a decidir inscrições.")
      .setRequired(true)
  )
  .addRoleOption((option) =>
    option
      .setName("cargo_verificado")
      .setDescription("Cargo concedido após aprovação.")
      .setRequired(true)
  );
const comandoConfigurarTickets = new SlashCommandBuilder()
  .setName("configurar-tickets")
  .setDescription("Configura o sistema de tickets gerais da Baixada Paulista.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addRoleOption((option) => option.setName("cargo_staff").setDescription("Primeiro cargo autorizado a atender tickets.").setRequired(true))
  .addChannelOption((option) => option.setName("categoria").setDescription("Categoria onde os canais de ticket serão criados.").addChannelTypes(ChannelType.GuildCategory).setRequired(true))
  .addRoleOption((option) => option.setName("cargo_staff_2").setDescription("Segundo cargo autorizado (opcional)."))
  .addRoleOption((option) => option.setName("cargo_staff_3").setDescription("Terceiro cargo autorizado (opcional)."))
  .addRoleOption((option) => option.setName("cargo_staff_4").setDescription("Quarto cargo autorizado (opcional)."))
  .addRoleOption((option) => option.setName("cargo_staff_5").setDescription("Quinto cargo autorizado (opcional)."));
const comandoConfigurarLogsTickets = new SlashCommandBuilder()
  .setName("configurar-logs-tickets")
  .setDescription("Define o canal que receberá logs de encerramento e avaliações.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption((option) => option.setName("canal").setDescription("Canal de logs e avaliações dos tickets.").addChannelTypes(ChannelType.GuildText).setRequired(true));
const comandoLogsTickets = new SlashCommandBuilder()
  .setName("logs-tickets")
  .setDescription("Consulta o registro de um ticket pelo número.")
  .addIntegerOption((option) => option.setName("numero").setDescription("Número do ticket que deseja consultar.").setMinValue(1).setRequired(true));
const comandoPainelTickets = new SlashCommandBuilder()
  .setName("painel-tickets")
  .setDescription("Publica o painel de atendimento geral da Baixada Paulista.");
const comandoClear = new SlashCommandBuilder()
  .setName("clear")
  .setDescription("Limpa mensagens do canal (até 1.000 por execução).")
  .addIntegerOption((option) => option.setName("quantidade").setDescription("Quantidade de mensagens para apagar (1 a 1.000). ").setMinValue(1).setMaxValue(1000).setRequired(true));
const comandoSay = new SlashCommandBuilder()
  .setName("say")
  .setDescription("Faz o bot enviar uma mensagem.")
  .addStringOption((option) => option.setName("mensagem").setDescription("Texto que o bot deverá enviar.").setMaxLength(2000).setRequired(true))
  .addChannelOption((option) => option.setName("canal").setDescription("Canal onde a mensagem será enviada.").addChannelTypes(ChannelType.GuildText).setRequired(false));
const comandoEmbed = new SlashCommandBuilder()
  .setName("embed")
  .setDescription("Cria uma embed personalizada para a Baixada Paulista.")
  .addStringOption((option) => option.setName("descricao").setDescription("Descrição principal da embed.").setMaxLength(4000).setRequired(true))
  .addStringOption((option) => option.setName("titulo").setDescription("Título da embed.").setMaxLength(256).setRequired(false))
  .addStringOption((option) => option.setName("cor").setDescription("Cor hexadecimal, exemplo: #8E44AD.").setMaxLength(7).setRequired(false))
  .addStringOption((option) => option.setName("campos").setDescription("Um campo por linha, no formato Nome | Valor.").setMaxLength(3000).setRequired(false))
  .addStringOption((option) => option.setName("imagem").setDescription("URL da imagem grande.").setMaxLength(500).setRequired(false))
  .addStringOption((option) => option.setName("thumbnail").setDescription("URL da miniatura.").setMaxLength(500).setRequired(false))
  .addStringOption((option) => option.setName("rodape").setDescription("Texto do rodapé.").setMaxLength(2048).setRequired(false))
  .addStringOption((option) => option.setName("autor").setDescription("Nome do autor exibido no topo.").setMaxLength(256).setRequired(false))
  .addChannelOption((option) => option.setName("canal").setDescription("Canal onde a embed será publicada.").addChannelTypes(ChannelType.GuildText).setRequired(false));
const comandoAvaliacoes = new SlashCommandBuilder()
  .setName("avaliacoes")
  .setDescription("Consulta as avaliações dos atendimentos da Baixada Paulista.");
async function registrarComandos() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  await rest.put(
    Routes.applicationGuildCommands(
      client.application.id,
      GUILD_ID
    ),
    {
      body: [
        comandoPainel.toJSON(),
        comandoConfigurar.toJSON(),
        comandoConfigurarTickets.toJSON(),
        comandoConfigurarLogsTickets.toJSON(),
        comandoLogsTickets.toJSON(),
        comandoPainelTickets.toJSON(),
        comandoClear.toJSON(),
        comandoSay.toJSON(),
        comandoEmbed.toJSON(),
        comandoAvaliacoes.toJSON(),
      ],
    }
  );
  console.log("Comandos registrados com sucesso.");
}
// ======================================================
// TICKETS
// ======================================================
async function encontrarTicket(guild, userId) {
  await guild.channels.fetch();
  return guild.channels.cache.find((channel) => {
    if (
      channel.type !== ChannelType.GuildText ||
      !channel.topic?.startsWith(`whitelist|${userId}|`)
    ) {
      return false;
    }
    const status = channel.topic.split("|")[3];
    return [
      "pending",
      "verified",
      "paused",
      "responding",
      "submitted",
    ].includes(status);
  });
}
async function criarTicket(guild, user) {
  const existente = await encontrarTicket(guild, user.id);
  if (existente) {
    return { channel: existente, created: false };
  }
  const nome =
    user.username
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 20) || "jogador";
  const channel = await guild.channels.create({
    name: `wl-${nome}`,
    type: ChannelType.GuildText,
    topic: `whitelist|${user.id}|${Date.now()}|pending`,
    permissionOverwrites: [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      {
        id: client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.AddReactions,
          PermissionFlagsBits.ManageMessages,
        ],
      },
    ],
  });
  return { channel, created: true };
}
// ======================================================
// LIMPEZA DAS MENSAGENS DE VERIFICAÇÃO
// ======================================================
async function limparMensagensVerificacao(channel) {
  try {
    const mensagens = await channel.messages.fetch({
      limit: 100,
    });
    const termos = [
      "verificação de conta",
      "vinculação concluída",
      "vinculação completada",
      "verificação temporariamente indisponível",
      "tempo de verificação esgotado",
    ];
    for (const mensagem of mensagens.values()) {
      if (mensagem.author.id !== client.user.id) continue;
      const conteudo = [
        mensagem.content || "",
        ...mensagem.embeds.map((embed) =>
          `${embed.title || ""} ${embed.description || ""}`
        ),
      ]
        .join(" ")
        .toLowerCase();
      if (termos.some((termo) => conteudo.includes(termo))) {
        await mensagem.delete().catch(() => {});
      }
    }
  } catch (error) {
    console.error("Erro ao limpar mensagens:", error);
  }
}
// ======================================================
// VERIFICAÇÃO BLOXLINK
// ======================================================
async function iniciarVerificacao(channel, userId, criadoEm) {
  if (verificacoesAtivas.has(channel.id)) return;
  verificacoesAtivas.add(channel.id);
  const prazoFinal = criadoEm + TEMPO_VERIFICACAO;
  let errosConsecutivos = 0;
  try {
    while (Date.now() < prazoFinal) {
      let resultado;
      try {
        resultado = await bloxlink.discordToRoblox(userId);
      } catch (error) {
        resultado = {
          error: error.message || "Erro na API",
        };
      }
      if (resultado?.robloxID) {
        const robloxId = String(resultado.robloxID);
        await channel.setTopic(
          `whitelist|${userId}|${criadoEm}|verified|${robloxId}`
        );
        await limparMensagensVerificacao(channel);
        const mensagem = await channel.send({
          content: `<@${userId}>`,
          embeds: [
            criarEmbed(
              "VINCULAÇÃO CONCLUÍDA!",
              [
                "Sua conta Roblox foi identificada e vinculada com sucesso.",
                "",
                `**Roblox User ID:** \`${robloxId}\``,
                "",
                "**Reaja com 🟣 para iniciar o questionário.**",
              ].join("\n")
            ),
          ],
          allowedMentions: {
            users: [userId],
          },
        });
        await mensagem.react(REACAO_INICIO);
        dados.sessions[userId] = {
          status: "aguardando_reacao",
          userId,
          guildId: channel.guild.id,
          channelId: channel.id,
          robloxId,
          startMessageId: mensagem.id,
          createdAt: Date.now(),
        };
        salvarDados();
        console.log(
          `Roblox vinculado: Discord ${userId} | Roblox ${robloxId}`
        );
        return;
      }
      if (resultado?.error === "User not found") {
        errosConsecutivos = 0;
      } else {
        errosConsecutivos++;
        console.warn("Erro Bloxlink:", resultado?.error);
      }
      if (errosConsecutivos >= 3) {
        await channel.setTopic(
          `whitelist|${userId}|${criadoEm}|paused`
        );
        await channel.send({
          embeds: [
            criarEmbed(
              "VERIFICAÇÃO INDISPONÍVEL",
              "Não foi possível consultar o Bloxlink neste momento. Seu ticket continuará aberto. Avise a equipe responsável."
            ),
          ],
        });
        return;
      }
      await sleep(
        Math.min(
          INTERVALO_VERIFICACAO,
          Math.max(0, prazoFinal - Date.now())
        )
      );
    }
    await channel.send({
      embeds: [
        criarEmbed(
          "TEMPO ESGOTADO",
          "Você não concluiu a vinculação com o Bloxlink dentro de **5 minutos**. Este ticket será encerrado em 8 segundos."
        ),
      ],
    });
    await sleep(8000);
    await channel.delete("Prazo de verificação expirado.");
  } catch (error) {
    console.error("Erro na verificação:", error);
  } finally {
    verificacoesAtivas.delete(channel.id);
  }
}
// ======================================================
// DADOS DO ROBLOX
// ======================================================
async function buscarNomeRoblox(robloxId) {
  try {
    const resposta = await fetch(
      `https://users.roblox.com/v1/users/${robloxId}`
    );
    if (!resposta.ok) return null;
    const usuario = await resposta.json();
    return usuario.name || null;
  } catch (error) {
    console.error("Erro ao buscar nome Roblox:", error);
    return null;
  }
}
// ======================================================
// QUESTIONÁRIO
// ======================================================
function montarPerguntaEmbed(sessao, indice) {
  const item = sessao.perguntas[indice];
  const opcoes = item.opcoes.map(
    (opcao, i) => `${i + 1}️⃣ ${opcao.texto}`
  );
  return criarEmbed(
    `RECRUTAMENTO • PERGUNTA ${indice + 1}/${sessao.perguntas.length}`,
    [
      `**${item.pergunta}**`,
      "",
      ...opcoes,
      "",
      "Digite somente o número da alternativa escolhida: **1, 2 ou 3**.",
      "",
      "⏳ **Tempo para responder: 10 minutos.**",
    ].join("\n")
  );
}
async function aguardarResposta(channel, userId, tempo) {
  const mensagens = await channel.awaitMessages({
    filter: (message) =>
      message.author.id === userId &&
      !message.author.bot &&
      ["1", "2", "3"].includes(message.content.trim()),
    max: 1,
    time: tempo,
    errors: ["time"],
  });
  return mensagens.first();
}
async function finalizarPorTempo(sessao, mensagem, texto) {
  sessao.status = "tempo_esgotado";
  salvarDados();
  await mensagem.edit({
    content: null,
    embeds: [
      criarEmbed("TEMPO ESGOTADO", texto),
    ],
  }).catch(() => {});
  const canal = await client.channels
    .fetch(sessao.channelId)
    .catch(() => null);
  if (canal?.isTextBased()) {
    const partes = (canal.topic || "").split("|");
    await canal.setTopic(
      `whitelist|${sessao.userId}|${partes[2] || Date.now()}|closed`
    ).catch(() => {});
    await canal.permissionOverwrites.edit(sessao.userId, {
      SendMessages: false,
      AddReactions: false,
    }).catch(() => {});
  }
}
// ======================================================
// ENVIO PARA ANÁLISE DA STAFF E EXCLUSÃO DO TICKET
// ======================================================
async function enviarParaAnalise(sessao, mensagem) {
  const config = dados.config[sessao.guildId];
  const guild = await client.guilds.fetch(sessao.guildId);
  const canalStaff = config?.canalStaff
    ? await guild.channels
        .fetch(config.canalStaff)
        .catch(() => null)
    : null;
  if (!canalStaff || !canalStaff.isTextBased()) {
    await mensagem.edit({
      content: null,
      embeds: [
        criarEmbed(
          "INSCRIÇÃO REGISTRADA",
          [
            "Suas respostas foram recebidas com sucesso.",
            "",
            "Entretanto, o canal de análise da equipe ainda não está configurado.",
            "",
            "Seu ticket continuará aberto. Avise a administração.",
          ].join("\n")
        ),
      ],
    });
    sessao.status = "aguardando_configuracao";
    salvarDados();
    return;
  }
  const resumo = sessao.respostas
    .map(
      (resposta, i) =>
        `**${i + 1}. ${resposta.pergunta}**\n${resposta.resposta} ${
          resposta.correta ? "✅" : "✖️"
        }`
    )
    .join("\n\n");
  const descricao = [
    `**Jogador:** <@${sessao.userId}>`,
    `**Roblox:** ${sessao.robloxNome || "Nome indisponível"} (\`${sessao.robloxId}\`)`,
    `**Acertos:** ${sessao.acertos}/${sessao.perguntas.length}`,
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    "",
    "**📋 RESPOSTAS DO QUESTIONÁRIO**",
    "",
    resumo,
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    "",
    "**📖 HISTÓRIA DO PERSONAGEM**",
    "",
    sessao.historia || "Não enviada.",
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    "",
    "A decisão final é de responsabilidade da equipe staff.",
  ].join("\n");
  const embed = criarEmbed(
    "📋 NOVA INSCRIÇÃO PARA ANÁLISE",
    descricao.slice(0, 4000)
  );
  const analise = await canalStaff.send({
    embeds: [embed],
  });
  const botoes = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`wl_aprovar_${sessao.userId}_${analise.id}`)
      .setLabel("Aprovar")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`wl_reprovar_${sessao.userId}_${analise.id}`)
      .setLabel("Reprovar")
      .setEmoji("✖️")
      .setStyle(ButtonStyle.Danger)
  );
  await analise.edit({
    components: [botoes],
  });
  sessao.status = "aguardando_staff";
  sessao.reviewMessageId = analise.id;
  sessao.createdAt = sessao.createdAt || Date.now();
  salvarDados();
  // MENSAGEM FINAL AO JOGADOR
  await mensagem.edit({
    content: null,
    embeds: [
      criarEmbed(
        "🎉 WHITELIST CONCLUÍDA!",
        [
          "Parabéns! Você concluiu todas as etapas do recrutamento da **Baixada Paulista**.",
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          "📋 **INSCRIÇÃO ENVIADA**",
          "",
          "Suas respostas e a história do seu personagem foram encaminhadas para análise da equipe staff.",
          "",
          "🔎 **PRÓXIMA ETAPA**",
          "",
          "A equipe irá analisar sua inscrição e decidir se ela será aprovada ou reprovada.",
          "",
          "📩 **RESULTADO**",
          "",
          "Você receberá o resultado por mensagem privada no Discord.",
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          "",
          "🟣 **Obrigado por participar do recrutamento da Baixada Paulista!**",
          "",
          "Este ticket será excluído permanentemente em **10 segundos**.",
        ].join("\n")
      ),
    ],
  });
  const ticketId = mensagem.channel.id;
  console.log(
    `Whitelist concluída para ${sessao.userId}. Aguardando 10 segundos para EXCLUIR o ticket ${ticketId}.`
  );
  // AGUARDA 10 SEGUNDOS
  await sleep(TEMPO_FECHAMENTO);
  // EXCLUSÃO REAL DO CANAL
  try {
    const canalTicket = await guild.channels
      .fetch(ticketId)
      .catch(() => null);
    if (!canalTicket) {
      console.log(
        `O ticket ${ticketId} já não existe.`
      );
      return;
    }
    const botMember = await guild.members.fetchMe();
    const permissoes = canalTicket.permissionsFor(botMember);
    if (
      !permissoes?.has(PermissionFlagsBits.ManageChannels)
    ) {
      throw new Error(
        "O bot não possui a permissão Gerenciar canais neste ticket."
      );
    }
    await canalTicket.delete(
      "Whitelist concluída. Exclusão automática do ticket após 10 segundos."
    );
    console.log(
      `TICKET DELETADO COM SUCESSO! Canal ${ticketId} | Jogador ${sessao.userId}.`
    );
  } catch (error) {
    console.error(
      `FALHA AO DELETAR O TICKET ${ticketId}:`,
      error.code || error.message
    );
    console.error(
      "Verifique a permissão Gerenciar canais e as permissões específicas do canal."
    );
  }
}
// ======================================================
// INICIAR QUESTIONÁRIO
// ======================================================
async function iniciarQuestionario(channel, userId) {
  if (questionariosAtivos.has(userId)) return;
  const sessao = dados.sessions[userId];
  if (!sessao || sessao.status !== "aguardando_reacao") {
    return;
  }
  questionariosAtivos.add(userId);
  try {
    const mensagem = await channel.messages.fetch(
      sessao.startMessageId
    );
    sessao.perguntas = embaralhar(PERGUNTAS).map((pergunta) => {
      const opcoes = embaralhar([
        {
          texto: pergunta.correta,
          correta: true,
        },
        ...pergunta.erradas.map((texto) => ({
          texto,
          correta: false,
        })),
      ]);
      return {
        pergunta: pergunta.pergunta,
        opcoes,
      };
    });
    sessao.respostas = [];
    sessao.acertos = 0;
    sessao.status = "respondendo";
    salvarDados();
    for (let i = 0; i < sessao.perguntas.length; i++) {
      await mensagem.edit({
        content: null,
        embeds: [
          montarPerguntaEmbed(sessao, i),
        ],
      });
      let resposta;
      try {
        resposta = await aguardarResposta(
          channel,
          userId,
          TEMPO_PERGUNTA
        );
      } catch {
        await finalizarPorTempo(
          sessao,
          mensagem,
          `Você não respondeu à pergunta ${i + 1} dentro do prazo de **10 minutos**. O recrutamento foi encerrado.`
        );
        return;
      }
      const numero = Number(resposta.content.trim());
      await resposta.delete().catch(() => {});
      const opcao =
        sessao.perguntas[i].opcoes[numero - 1];
      if (opcao.correta) {
        sessao.acertos++;
      }
      sessao.respostas.push({
        pergunta: sessao.perguntas[i].pergunta,
        resposta: `${numero}️⃣ ${opcao.texto}`,
        correta: opcao.correta,
      });
      salvarDados();
    }
    // HISTÓRIA DO PERSONAGEM
    await mensagem.edit({
      embeds: [
        criarEmbed(
          "HISTÓRIA DO PERSONAGEM • ETAPA FINAL",
          [
            "Conte a história do seu personagem com suas próprias palavras.",
            "",
            `• Escreva pelo menos **${MIN_CARACTERES_HISTORIA} caracteres**.`,
            "• Você terá **10 minutos** para concluir.",
            "• Não utilize inteligência artificial para elaborar o texto.",
            "",
            "Envie sua história em uma única mensagem neste ticket.",
          ].join("\n")
        ),
      ],
    });
    const inicioHistoria = Date.now();
    let historiaValida = false;
    while (!historiaValida) {
      const restante =
        TEMPO_PERGUNTA - (Date.now() - inicioHistoria);
      if (restante <= 0) {
        await finalizarPorTempo(
          sessao,
          mensagem,
          `Você não enviou uma história com pelo menos ${MIN_CARACTERES_HISTORIA} caracteres dentro do prazo de **10 minutos**.`
        );
        return;
      }
      let historiaMsg;
      try {
        const mensagens = await channel.awaitMessages({
          filter: (m) =>
            m.author.id === userId && !m.author.bot,
          max: 1,
          time: restante,
          errors: ["time"],
        });
        historiaMsg = mensagens.first();
      } catch {
        await finalizarPorTempo(
          sessao,
          mensagem,
          "O prazo de **10 minutos** para enviar a história do personagem terminou."
        );
        return;
      }
      const historiaTexto = historiaMsg.content.trim();
      const caracteres = historiaTexto.length;
      if (caracteres >= MIN_CARACTERES_HISTORIA) {
        sessao.historia = historiaTexto.slice(0, 3500);
        historiaValida = true;
      } else {
        await mensagem.edit({
          embeds: [
            criarEmbed(
              "HISTÓRIA INCOMPLETA",
              [
                `Sua história contém **${caracteres} caracteres**.`,
                "",
                `Escreva pelo menos **${MIN_CARACTERES_HISTORIA} caracteres**.`,
                "",
                "⏳ O tempo continua contando: **10 minutos no total**.",
              ].join("\n")
            ),
          ],
        });
      }
      await historiaMsg.delete().catch(() => {});
    }
    salvarDados();
    sessao.robloxNome = await buscarNomeRoblox(
      sessao.robloxId
    );
    await enviarParaAnalise(sessao, mensagem);
  } catch (error) {
    console.error("Erro no questionário:", error);
    const canal = await client.channels
      .fetch(sessao.channelId)
      .catch(() => null);
    if (canal?.isTextBased()) {
      await canal.send({
        embeds: [
          criarEmbed(
            "ERRO NO QUESTIONÁRIO",
            "Ocorreu um problema técnico durante o recrutamento. Suas respostas foram preservadas quando possível. Avise a administração."
          ),
        ],
      }).catch(() => {});
    }
  } finally {
    questionariosAtivos.delete(userId);
  }
}
// ======================================================
// APROVAR OU REPROVAR INSCRIÇÃO
// ======================================================
async function decidirInscricao(
  interaction,
  aprovar,
  userId,
  reviewMessageId
) {
  const chave =
    `${interaction.guildId}:${userId}:${reviewMessageId}`;
  if (decisoesAtivas.has(chave)) {
    await interaction.reply({
      content: "Esta inscrição já está sendo analisada por outro membro da staff.",
      flags: MessageFlags.Ephemeral,
    }).catch(() => {});
    return;
  }
  decisoesAtivas.add(chave);
  try {
    await interaction.deferUpdate();
    const sessao = dados.sessions[userId];
    if (
      !sessao ||
      sessao.status !== "aguardando_staff" ||
      sessao.reviewMessageId !== reviewMessageId ||
      interaction.message.id !== reviewMessageId ||
      sessao.guildId !== interaction.guildId
    ) {
      await interaction.followUp({
        content: "Esta inscrição já foi decidida ou este botão pertence a uma análise antiga.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const config = dados.config[interaction.guildId];
    const membroStaff = await interaction.guild.members.fetch(
      interaction.user.id
    );
    const temPermissao =
      membroStaff.permissions.has(
        PermissionFlagsBits.Administrator
      ) ||
      (
        config?.cargoStaff &&
        membroStaff.roles.cache.has(config.cargoStaff)
      );
    if (!temPermissao) {
      await interaction.followUp({
        content: "Você não tem autorização para decidir inscrições da whitelist.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    sessao.status = aprovar ? "aprovado" : "reprovado";
    sessao.decidedBy = interaction.user.id;
    sessao.decidedAt = Date.now();
    salvarDados();
    const guild = interaction.guild;
    const membro = await guild.members
      .fetch(userId)
      .catch(() => null);
    let cargoConcedido = false;
    let cargoNaoVerificadoRemovido = false;
    let apelidoAtualizado = false;
    if (aprovar && membro) {
      // REMOVE O CARGO "・✖️｜Não Verificado"
      try {
        await guild.roles.fetch();
        const cargoNaoVerificado = await guild.roles
          .fetch(CARGO_NAO_VERIFICADO_ID)
          .catch(() => null);
        if (
          cargoNaoVerificado &&
          membro.roles.cache.has(CARGO_NAO_VERIFICADO_ID)
        ) {
          await membro.roles.remove(
            CARGO_NAO_VERIFICADO_ID,
            "Whitelist aprovada pela equipe staff."
          );
          cargoNaoVerificadoRemovido = true;
          console.log(
            `Cargo ${CARGO_NAO_VERIFICADO_ID} removido de ${membro.user.tag}.`
          );
        } else if (!cargoNaoVerificado) {
          console.warn(
            `O cargo de não verificado (${CARGO_NAO_VERIFICADO_ID}) não foi encontrado no servidor.`
          );
        } else {
          console.log(
            `O jogador ${membro.user.tag} não possuía o cargo de não verificado.`
          );
        }
      } catch (error) {
        console.warn(
          `Erro ao remover o cargo ${CARGO_NAO_VERIFICADO_ID}:`,
          error.message
        );
      }
      // CONCEDE OS DOIS CARGOS DE APROVAÇÃO PELOS IDS CONFIGURADOS
      const cargosConcedidos = [];
      for (const cargoId of CARGOS_APROVACAO_IDS) {
        try {
          const cargo = await guild.roles.fetch(cargoId);
          if (!cargo) {
            console.warn(`Cargo de aprovação ${cargoId} não encontrado.`);
            continue;
          }
          await membro.roles.add(
            cargoId,
            "Whitelist aprovada pela equipe staff."
          );
          cargosConcedidos.push(cargoId);
          console.log(
            `Cargo ${cargoId} concedido a ${membro.user.tag}.`
          );
        } catch (error) {
          console.warn(
            `Erro ao conceder o cargo ${cargoId}:`,
            error.message
          );
        }
      }
      cargoConcedido = cargosConcedidos.length === CARGOS_APROVACAO_IDS.length;
      // ATUALIZA O APELIDO
      const nomeDiscord = membro.displayName;
      const nomeRoblox =
        sessao.robloxNome || `Roblox ${sessao.robloxId}`;
      // PRESERVA O SUFIXO DO ROBLOX NO LIMITE DE 32 CARACTERES
      const sufixo = ` [@${nomeRoblox}]`;
      const apelido =
        `${nomeDiscord.slice(0, Math.max(0, 32 - sufixo.length))}${sufixo}`;
      await membro
        .setNickname(apelido, "Whitelist aprovada.")
        .then(() => {
          apelidoAtualizado = true;
        })
        .catch((error) => {
          console.warn("Erro ao atualizar apelido:", error.message);
        });
    }
    const titulo = aprovar
      ? "WHITELIST APROVADA!"
      : "WHITELIST REPROVADA";
    const textoDM = aprovar
      ? [
          "Parabéns! Sua inscrição na **Baixada Paulista** foi aprovada pela equipe staff.",
          "",
          "Seu acesso foi liberado. Seja bem-vindo à cidade!",
        ].join("\n")
      : [
          "Sua inscrição na **Baixada Paulista** não foi aprovada nesta análise.",
          "",
          "Agradecemos seu interesse. Caso tenha dúvidas, procure a equipe pelos canais oficiais do servidor.",
        ].join("\n");
    let dmEnviada = true;
    if (membro) {
      await membro.send({
        embeds: [
          criarEmbed(titulo, textoDM),
        ],
      }).catch(() => {
        dmEnviada = false;
      });
    } else {
      dmEnviada = false;
    }
    const canalResultados = config?.canalResultados
      ? await guild.channels
          .fetch(config.canalResultados)
          .catch(() => null)
      : null;
    if (canalResultados?.isTextBased()) {
      await canalResultados.send({
        embeds: [
          criarEmbed(
            titulo,
            [
              `**Jogador:** <@${userId}>`,
              `**Roblox:** ${sessao.robloxNome || "Não identificado"} (\`${sessao.robloxId}\`)`,
              `**Decisão por:** <@${interaction.user.id}>`,
              aprovar
                ? `**Cargo Não Verificado removido:** ${cargoNaoVerificadoRemovido ? "Sim" : "Não (não possuía o cargo ou ele não foi encontrado)"}`
                : "",
              aprovar
                ? `**Dois cargos de aprovação:** ${cargoConcedido ? "Concedidos" : "Um ou mais não foram concedidos; confira o console."}`
                : "",
              aprovar
                ? `**IDs dos cargos de aprovação:** ${CARGOS_APROVACAO_IDS.join(" / ")}`
                : "",
              aprovar
                ? `**Apelido atualizado:** ${apelidoAtualizado ? "Sim" : "Não"}`
                : "",
              `**DM enviada:** ${dmEnviada ? "Sim" : "Não (mensagens privadas fechadas ou usuário indisponível)"}`,
            ].filter(Boolean).join("\n")
          ),
        ],
      }).catch((error) => {
        console.error("Erro ao publicar resultado:", error);
      });
    }
    await interaction.editReply({
      embeds: [
        criarEmbed(
          titulo,
          [
            `**Jogador:** <@${userId}>`,
            `**Decisão por:** <@${interaction.user.id}>`,
            "",
            "Esta inscrição foi finalizada.",
          ].join("\n")
        ),
      ],
      components: [],
    });
    // O TICKET PODE JÁ TER SIDO EXCLUÍDO.
    // A DECISÃO DA STAFF CONTINUA FUNCIONANDO SEM ELE.
    const canalTicket = await guild.channels
      .fetch(sessao.channelId)
      .catch(() => null);
    if (canalTicket?.isTextBased()) {
      await canalTicket.send({
        embeds: [
          criarEmbed(
            titulo,
            aprovar
              ? "A equipe staff aprovou sua whitelist. Você também receberá os detalhes por mensagem privada."
              : "A equipe staff analisou sua inscrição e decidiu reprová-la. Consulte sua mensagem privada para mais informações."
          ),
        ],
      }).catch(() => {});
      const partes = (canalTicket.topic || "").split("|");
      await canalTicket.setTopic(
        `whitelist|${userId}|${partes[2] || Date.now()}|${aprovar ? "approved" : "rejected"}`
      ).catch(() => {});
    }
  } catch (error) {
    console.error("Erro ao decidir inscrição:", error);
    await interaction.followUp({
      content: "Ocorreu um erro ao registrar a decisão. Verifique as permissões do bot.",
      flags: MessageFlags.Ephemeral,
    }).catch(() => {});
  } finally {
    decisoesAtivas.delete(chave);
  }
}
// ======================================================
// PAINEL PRINCIPAL
// ======================================================
async function publicarPainel(interaction) {
  await interaction.deferReply({
    flags: MessageFlags.Ephemeral,
  });
  const painel = criarEmbed(
    "🟣 CENTRAL DE WHITELIST",
    [
      "**BAIXADA PAULISTA ・ RECRUTAMENTO OFICIAL**",
      "",
      "Seja muito bem-vindo à **Baixada Paulista!**",
      "",
      "Está preparado para fazer parte da nossa cidade? Sua jornada começa aqui!",
      "",
      "Antes de ingressar oficialmente, é necessário concluir nosso **processo de whitelist**, seguindo todas as etapas e orientações apresentadas abaixo.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "📋 **ETAPAS DO RECRUTAMENTO**",
      "",
      "**01 ・ ABERTURA DO TICKET**",
      "Clique no botão abaixo para iniciar seu recrutamento e abrir um atendimento privado com a equipe.",
      "",
      "**02 ・ VINCULAÇÃO DA CONTA**",
      "Utilize o comando `/verify` do **Bloxlink** para vincular sua conta Roblox ao Discord.",
      "",
      "**03 ・ CONFIRMAÇÃO**",
      "Aguarde a confirmação da vinculação pelo bot e siga todas as instruções enviadas no ticket.",
      "",
      "**04 ・ QUESTIONÁRIO**",
      "Responda às **11 perguntas oficiais** sobre regras, condutas e situações de Roleplay.",
      "",
      "**05 ・ HISTÓRIA DO PERSONAGEM**",
      "Desenvolva a história do seu personagem com, no mínimo, **300 caracteres**, apresentando sua trajetória e personalidade.",
      "",
      "**06 ・ ANÁLISE DA EQUIPE**",
      "Após concluir todas as etapas, sua inscrição será encaminhada à **equipe responsável**, que realizará a análise e determinará o resultado final.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "⏱️ **PRAZOS DO RECRUTAMENTO**",
      "",
      "• Vinculação Bloxlink: **05 minutos**.",
      "• Cada pergunta: **10 minutos**.",
      "• História do personagem: **10 minutos**.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "⚠️ **ORIENTAÇÕES IMPORTANTES**",
      "",
      "• Utilize exclusivamente **sua própria conta Roblox**.",
      "• Leia todas as perguntas com atenção antes de responder.",
      "• Responda com **sinceridade, clareza e responsabilidade**.",
      "• A história do personagem deve ser **autoral**, criada por você.",
      "• Não abra múltiplos tickets para o mesmo recrutamento.",
      "• A conclusão de todas as etapas **não garante aprovação automática**.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "🟣 **SUA HISTÓRIA NA CIDADE COMEÇA AQUI!**",
      "",
      "Prepare-se, siga as instruções e dê o primeiro passo para fazer parte da **Baixada Paulista**.",
      "",
      "**ESTAMOS AGUARDANDO VOCÊ!**",
      "",
      "*BAIXADA PAULISTA © ・ RECRUTAMENTO OFICIAL*",
    ].join("\n")
  );
  const botao = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("abrir_whitelist")
      .setLabel("Iniciar Whitelist")
      .setEmoji("📑")
      .setStyle(ButtonStyle.Danger)
  );
  await interaction.channel.send({
    embeds: [painel],
    components: [botao],
  });
  await interaction.editReply({
    content: "✅ Painel da Baixada Paulista publicado com sucesso!",
  });
}
// ======================================================
// PAINEL E COMANDOS DOS TICKETS GERAIS
// ======================================================
async function publicarPainelTickets(interaction) {
  const painel = criarEmbed(
    "🎫 BAIXADA PAULISTA",
    [
      "### **CENTRAL DE ATENDIMENTO OFICIAL**",
      "",
      "Seja muito bem-vindo à **Central de Atendimento da Baixada Paulista!**",
      "",
      "Este é o **canal oficial de atendimento** para entrar em contato com nossa equipe. Estamos à disposição para ouvir, orientar e solucionar suas solicitações.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "### 📂 **CATEGORIAS DE ATENDIMENTO**",
      "",
      "Selecione uma das opções disponíveis no **menu abaixo**, de acordo com o assunto que deseja tratar.",
      "",
      "🟣 **Denunciar Player**",
      "Reporte jogadores que estejam **descumprindo as regras** da cidade.",
      "",
      "❓ **Dúvidas**",
      "Esclareça suas dúvidas sobre a **cidade, sistemas e regulamentos**.",
      "",
      "📢 **Reclamações**",
      "Registre reclamações sobre **situações ou acontecimentos** na cidade.",
      "",
      "📩 **Solicitações**",
      "Encaminhe seus **pedidos e solicitações** diretamente à nossa equipe.",
      "",
      "🛠️ **Facções e Corporações**",
      "Trate de assuntos relacionados às **facções e corporações** da cidade.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "### ⚠️ **INFORMAÇÕES IMPORTANTES**",
      "",
      "- **Selecione a categoria correta** antes de abrir seu ticket.",
      "- **Descreva sua situação** com o máximo de detalhes possível.",
      "- Evite abrir **tickets repetidos** sobre o mesmo assunto.",
      "- Aguarde o atendimento de um **membro autorizado da equipe**.",
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━",
      "",
      "🟣 **BAIXADA PAULISTA**",
      "*Organização, respeito e compromisso com a comunidade.*",
    ].join("\n")
  );
  const menu = new StringSelectMenuBuilder()
    .setCustomId("ct_categoria")
    .setPlaceholder("Escolha o tipo de atendimento")
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(CATEGORIAS_TICKETS.map((categoria) => ({
      label: categoria.label,
      value: categoria.value,
      description: categoria.description,
      emoji: categoria.emoji,
    })));
  await interaction.channel.send({ embeds: [painel], components: [new ActionRowBuilder().addComponents(menu)] });
  await interaction.reply({ content: "✅ Painel de tickets publicado com sucesso!", flags: MessageFlags.Ephemeral });
}
async function executarClear(interaction, quantidade) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = interaction.channel;
  const mensagens = [];
  let before;
  while (mensagens.length < quantidade) {
    const lote = await channel.messages.fetch({
      limit: Math.min(100, quantidade - mensagens.length),
      ...(before ? { before } : {}),
    });
    if (!lote.size) break;
    mensagens.push(...lote.values());
    before = lote.last().id;
    if (lote.size < 100) break;
  }
  const recentes = mensagens.filter((m) => Date.now() - m.createdTimestamp < 14 * 24 * 60 * 60 * 1000);
  const antigas = mensagens.filter((m) => Date.now() - m.createdTimestamp >= 14 * 24 * 60 * 60 * 1000);
  let apagadas = 0;
  for (let i = 0; i < recentes.length; i += 100) {
    const lote = recentes.slice(i, i + 100);
    if (!lote.length) continue;
    const removidas = await channel.bulkDelete(lote, true).catch(async (error) => {
      console.warn("Falha na exclusão em massa; tentando individualmente:", error.message);
      let total = 0;
      for (const mensagem of lote) {
        if (await mensagem.delete().then(() => true).catch(() => false)) total++;
      }
      return { size: total };
    });
    apagadas += removidas.size || 0;
  }
  for (const mensagem of antigas) {
    if (await mensagem.delete().then(() => true).catch(() => false)) apagadas++;
  }
  await interaction.editReply({ content: `🧹 Foram apagadas **${apagadas} mensagens**. Limite por execução: **1.000**.` });
}
async function executarEmbedPersonalizada(interaction) {
  const descricao = interaction.options.getString("descricao", true);
  const titulo = interaction.options.getString("titulo");
  const corTexto = interaction.options.getString("cor") || "#8E44AD";
  const imagem = interaction.options.getString("imagem");
  const thumbnail = interaction.options.getString("thumbnail");
  const rodape = interaction.options.getString("rodape");
  const autor = interaction.options.getString("autor");
  const campos = interaction.options.getString("campos");
  const canal = interaction.options.getChannel("canal") || interaction.channel;
  const corLimpa = corTexto.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(corLimpa)) {
    await interaction.reply({ content: "✖️ Cor inválida. Use o formato hexadecimal, por exemplo `#8E44AD`.", flags: MessageFlags.Ephemeral });
    return;
  }
  const embed = new EmbedBuilder().setColor(parseInt(corLimpa, 16)).setDescription(descricao).setTimestamp();
  if (titulo) embed.setTitle(titulo);
  if (rodape) embed.setFooter({ text: rodape });
  else embed.setFooter({ text: "BAIXADA PAULISTA • feito por: contotantos" });
  if (autor) embed.setAuthor({ name: autor });
  if (imagem) embed.setImage(imagem);
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (campos) {
    const linhas = campos.split("\n").map((linha) => linha.trim()).filter(Boolean).slice(0, 25);
    for (const linha of linhas) {
      const separador = linha.indexOf("|");
      if (separador < 1) continue;
      const nome = linha.slice(0, separador).trim().slice(0, 256);
      const valor = linha.slice(separador + 1).trim().slice(0, 1024);
      if (nome && valor) embed.addFields({ name: nome, value: valor });
    }
  }
  await canal.send({ embeds: [embed] });
  await interaction.reply({ content: `✅ Embed publicada em ${canal}.`, flags: MessageFlags.Ephemeral });
}
// ======================================================
// INICIALIZAÇÃO
// ======================================================
client.once("clientReady", async () => {
  console.log(`Bot conectado como ${client.user.tag}`);
  try {
    await registrarComandos();
    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.channels.fetch();
    // Recupera o contador e os tickets ativos sem depender de memória temporária.
    const estadoTickets = obterDadosGuildTickets(guild.id);
    for (const channel of guild.channels.cache.values()) {
      if (channel.type !== ChannelType.GuildText || !channel.topic?.startsWith("central-ticket|")) continue;
      const partesTicket = channel.topic.split("|");
      const numeroTicket = Number(partesTicket[1]);
      estadoTickets.contador = Math.max(estadoTickets.contador, Number.isFinite(numeroTicket) ? numeroTicket : 0);
      if (partesTicket[4] === "open" && partesTicket[2] && !dadosTickets.tickets[channel.id]) {
        const categoriaRecuperada = CATEGORIAS_TICKETS.find((c) => c.value === partesTicket[3]);
        dadosTickets.tickets[channel.id] = {
          guildId: guild.id, ownerId: partesTicket[2], number: numeroTicket,
          category: partesTicket[3], categoryTitle: categoriaRecuperada?.title || "Outros",
          status: "open", openedAt: Date.now(), claimedBy: null, lastNotifiedAt: 0, addedMembers: [],
        };
      }
    }
    salvarDadosTickets();
    for (const channel of guild.channels.cache.values()) {
      if (
        channel.type !== ChannelType.GuildText ||
        !channel.topic?.startsWith("whitelist|")
      ) {
        continue;
      }
      const partes = channel.topic.split("|");
      const userId = partes[1];
      const criadoEm = Number(partes[2]);
      const status = partes[3];
      if (
        status === "pending" &&
        userId &&
        Number.isFinite(criadoEm)
      ) {
        iniciarVerificacao(channel, userId, criadoEm);
      }
    }
    for (const [userId, sessao] of Object.entries(dados.sessions)) {
      if (
        sessao.status === "aguardando_staff" &&
        sessao.reviewMessageId
      ) {
        console.log(
          `Inscrição aguardando staff recuperada: ${userId}`
        );
      }
    }
  } catch (error) {
    console.error("Erro na inicialização:", error);
  }
});
// ======================================================
// REAÇÃO PARA COMEÇAR O QUESTIONÁRIO
// ======================================================
client.on("messageReactionAdd", async (reaction, user) => {
  try {
    if (user.bot) return;
    if (reaction.partial) {
      await reaction.fetch();
    }
    if (reaction.message.partial) {
      await reaction.message.fetch();
    }
    if (reaction.emoji.name !== REACAO_INICIO) return;
    const sessao = dados.sessions[user.id];
    if (
      !sessao ||
      sessao.status !== "aguardando_reacao" ||
      sessao.startMessageId !== reaction.message.id ||
      sessao.channelId !== reaction.message.channelId
    ) {
      return;
    }
    if (questionariosAtivos.has(user.id)) return;
    const membroBot = await reaction.message.guild.members.fetch(
      client.user.id
    );
    const permissoes = reaction.message.channel.permissionsFor(
      membroBot
    );
    if (!permissoes?.has(PermissionFlagsBits.ManageMessages)) {
      console.error(
        "O bot não tem a permissão Gerenciar mensagens neste ticket."
      );
      await reaction.message.channel.send({
        embeds: [
          criarEmbed(
            "ERRO DE PERMISSÃO",
            "Não consigo remover a reação 🟣. A equipe precisa liberar a permissão **Gerenciar mensagens** para o bot neste canal."
          ),
        ],
      }).catch(() => {});
      return;
    }
    questionariosAtivos.add(user.id);
    try {
      await reaction.message.reactions.removeAll();
      console.log(
        `Reação removida com sucesso. Jogador ${user.id} iniciou a whitelist.`
      );
      await iniciarQuestionarioComBloqueio(
        reaction.message.channel,
        user.id
      );
    } catch (error) {
      console.error(
        "Erro ao remover reação ou iniciar questionário:",
        error
      );
      questionariosAtivos.delete(user.id);
      await reaction.message.channel.send({
        embeds: [
          criarEmbed(
            "ERRO AO INICIAR",
            "Não consegui concluir a remoção da reação. Verifique se o bot possui a permissão **Gerenciar mensagens** e tente novamente."
          ),
        ],
      }).catch(() => {});
    }
  } catch (error) {
    console.error("Erro ao processar reação:", error);
  }
});
// ======================================================
// INICIAR QUESTIONÁRIO COM BLOQUEIO JÁ ATIVO
// ======================================================
async function iniciarQuestionarioComBloqueio(channel, userId) {
  const sessao = dados.sessions[userId];
  if (!sessao || sessao.status !== "aguardando_reacao") {
    questionariosAtivos.delete(userId);
    return;
  }
  try {
    const mensagem = await channel.messages.fetch(
      sessao.startMessageId
    );
    sessao.perguntas = embaralhar(PERGUNTAS).map((pergunta) => {
      const opcoes = embaralhar([
        {
          texto: pergunta.correta,
          correta: true,
        },
        ...pergunta.erradas.map((texto) => ({
          texto,
          correta: false,
        })),
      ]);
      return {
        pergunta: pergunta.pergunta,
        opcoes,
      };
    });
    sessao.respostas = [];
    sessao.acertos = 0;
    sessao.status = "respondendo";
    salvarDados();
    for (let i = 0; i < sessao.perguntas.length; i++) {
      await mensagem.edit({
        content: null,
        embeds: [
          montarPerguntaEmbed(sessao, i),
        ],
      });
      let resposta;
      try {
        resposta = await aguardarResposta(
          channel,
          userId,
          TEMPO_PERGUNTA
        );
      } catch {
        await finalizarPorTempo(
          sessao,
          mensagem,
          `Você não respondeu à pergunta ${i + 1} dentro do prazo de **10 minutos**. O recrutamento foi encerrado.`
        );
        return;
      }
      const numero = Number(resposta.content.trim());
      await resposta.delete().catch(() => {});
      const opcao =
        sessao.perguntas[i].opcoes[numero - 1];
      if (opcao.correta) {
        sessao.acertos++;
      }
      sessao.respostas.push({
        pergunta: sessao.perguntas[i].pergunta,
        resposta: `${numero}️⃣ ${opcao.texto}`,
        correta: opcao.correta,
      });
      salvarDados();
    }
    // HISTÓRIA DO PERSONAGEM
    await mensagem.edit({
      embeds: [
        criarEmbed(
          "HISTÓRIA DO PERSONAGEM • ETAPA FINAL",
          [
            "Conte a história do seu personagem com suas próprias palavras.",
            "",
            `• Escreva pelo menos **${MIN_CARACTERES_HISTORIA} caracteres**.`,
            "• Você terá **10 minutos** para concluir.",
            "• Não utilize inteligência artificial para elaborar o texto.",
            "",
            "Envie sua história em uma única mensagem neste ticket.",
          ].join("\n")
        ),
      ],
    });
    const inicioHistoria = Date.now();
    let historiaValida = false;
    while (!historiaValida) {
      const restante =
        TEMPO_PERGUNTA - (Date.now() - inicioHistoria);
      if (restante <= 0) {
        await finalizarPorTempo(
          sessao,
          mensagem,
          `Você não enviou uma história com pelo menos ${MIN_CARACTERES_HISTORIA} caracteres dentro do prazo de **10 minutos**.`
        );
        return;
      }
      let historiaMsg;
      try {
        const mensagens = await channel.awaitMessages({
          filter: (m) =>
            m.author.id === userId && !m.author.bot,
          max: 1,
          time: restante,
          errors: ["time"],
        });
        historiaMsg = mensagens.first();
      } catch {
        await finalizarPorTempo(
          sessao,
          mensagem,
          "O prazo de **10 minutos** para enviar a história do personagem terminou."
        );
        return;
      }
      const historiaTexto = historiaMsg.content.trim();
      const caracteres = historiaTexto.length;
      if (caracteres >= MIN_CARACTERES_HISTORIA) {
        sessao.historia = historiaTexto.slice(0, 3500);
        historiaValida = true;
      } else {
        await mensagem.edit({
          embeds: [
            criarEmbed(
              "HISTÓRIA INCOMPLETA",
              [
                `Sua história contém **${caracteres} caracteres**.`,
                "",
                `Escreva pelo menos **${MIN_CARACTERES_HISTORIA} caracteres**.`,
                "",
                "⏳ O tempo continua contando: **10 minutos no total**.",
              ].join("\n")
            ),
          ],
        });
      }
      await historiaMsg.delete().catch(() => {});
    }
    salvarDados();
    sessao.robloxNome = await buscarNomeRoblox(
      sessao.robloxId
    );
    await enviarParaAnalise(sessao, mensagem);
  } catch (error) {
    console.error("Erro no questionário:", error);
    await channel.send({
      embeds: [
        criarEmbed(
          "ERRO NO QUESTIONÁRIO",
          "Ocorreu um problema técnico durante o recrutamento. Avise a administração."
        ),
      ],
    }).catch(() => {});
  } finally {
    questionariosAtivos.delete(userId);
  }
}
// ======================================================
// INTERAÇÕES
// ======================================================
client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      // ==========================================
      // PROTEÇÃO DOS COMANDOS
      // ==========================================
      const membroComando = await interaction.guild.members.fetch(
        interaction.user.id
      );
      const ehAdministrador = membroComando.permissions.has(
        PermissionFlagsBits.Administrator
      );
      const configAtual = dados.config[interaction.guildId];
      const ehStaff = configAtual?.cargoStaff
        ? membroComando.roles.cache.has(configAtual.cargoStaff)
        : false;
      // CONFIGURAR WHITELIST: SOMENTE ADMINISTRADORES
      if (
        interaction.commandName === "configurar-whitelist" &&
        !ehAdministrador
      ) {
        await interaction.reply({
          embeds: [
            criarEmbed(
              "ACESSO NEGADO",
              "Somente administradores podem configurar o sistema de whitelist."
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      // PAINEL WHITELIST: SOMENTE STAFF OU ADMINISTRADORES
      if (
        interaction.commandName === "painel-whitelist" &&
        !ehStaff &&
        !ehAdministrador
      ) {
        await interaction.reply({
          embeds: [
            criarEmbed(
              "ACESSO NEGADO",
              "Somente membros da equipe staff podem utilizar este comando."
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      if (interaction.commandName === "painel-whitelist") {
        await publicarPainel(interaction);
        return;
      }
      if (interaction.commandName === "configurar-whitelist") {
        const canalStaff =
          interaction.options.getChannel("canal_staff");
        const canalResultados =
          interaction.options.getChannel("canal_resultados");
        const cargoStaff =
          interaction.options.getRole("cargo_staff");
        const cargoVerificado =
          interaction.options.getRole("cargo_verificado");
        dados.config[interaction.guildId] = {
          canalStaff: canalStaff.id,
          canalResultados: canalResultados.id,
          cargoStaff: cargoStaff.id,
          cargoVerificado: cargoVerificado.id,
        };
        salvarDados();
        await interaction.reply({
          embeds: [
            criarEmbed(
              "CONFIGURAÇÃO SALVA!",
              [
                `**Canal de análise da staff:** ${canalStaff}`,
                `**Canal de resultados:** ${canalResultados}`,
                `**Cargo da staff:** ${cargoStaff}`,
                `**Cargo de aprovado:** ${cargoVerificado}`,
                "",
                "A configuração da whitelist foi atualizada com sucesso.",
              ].join("\n")
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      // CONFIGURAÇÃO DOS TICKETS GERAIS: SOMENTE ADMINISTRADORES
      if (interaction.commandName === "configurar-tickets") {
        if (!ehAdministrador) {
          await interaction.reply({ content: "⛔ Somente administradores podem configurar os tickets.", flags: MessageFlags.Ephemeral });
          return;
        }
        const cargoStaffTickets = interaction.options.getRole("cargo_staff", true);
        const categoriaTickets = interaction.options.getChannel("categoria", true);
        const cargosExtras = [2, 3, 4, 5]
          .map((numero) => interaction.options.getRole(`cargo_staff_${numero}`))
          .filter(Boolean);
        const cargosStaff = [cargoStaffTickets, ...cargosExtras];
        dadosTickets.configs[interaction.guildId] = {
          ...obterConfigTickets(interaction.guildId),
          cargoStaffId: cargoStaffTickets.id,
          cargosStaffIds: [...new Set(cargosStaff.map((cargo) => cargo.id))],
          categoriaId: categoriaTickets.id,
        };
        salvarDadosTickets();
        await interaction.reply({
          embeds: [criarEmbed("CONFIGURAÇÃO DE TICKETS SALVA!", `**Cargos autorizados:** ${cargosStaff.join(", ")}\n**Categoria dos canais:** ${categoriaTickets}\n\nTodos os cargos configurados poderão visualizar e atender os tickets.`)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      if (interaction.commandName === "configurar-logs-tickets") {
        if (!ehAdministrador) {
          await interaction.reply({ content: "⛔ Somente administradores podem configurar os logs.", flags: MessageFlags.Ephemeral });
          return;
        }
        const canalLogs = interaction.options.getChannel("canal", true);
        dadosTickets.configs[interaction.guildId] = {
          ...obterConfigTickets(interaction.guildId),
          canalLogsId: canalLogs.id,
        };
        salvarDadosTickets();
        await interaction.reply({ embeds: [criarEmbed("CANAL DE LOGS CONFIGURADO!", `Os registros de encerramento e todas as avaliações serão enviados para ${canalLogs}.`)], flags: MessageFlags.Ephemeral });
        return;
      }
      const ehStaffTickets = membroEhStaffTickets(membroComando, interaction.guildId);
      const comandosStaff = ["painel-tickets", "clear", "say", "embed", "avaliacoes", "logs-tickets"];
      if (comandosStaff.includes(interaction.commandName) && !ehStaffTickets && !ehAdministrador) {
        await interaction.reply({ content: "⛔ Somente a equipe staff autorizada pode utilizar este comando.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (interaction.commandName === "painel-tickets") {
        await publicarPainelTickets(interaction);
        return;
      }
      if (interaction.commandName === "clear") {
        await executarClear(interaction, interaction.options.getInteger("quantidade", true));
        return;
      }
      if (interaction.commandName === "say") {
        const texto = interaction.options.getString("mensagem", true);
        const canalDestino = interaction.options.getChannel("canal") || interaction.channel;
        await canalDestino.send({ content: texto });
        await interaction.reply({ content: `✅ Mensagem enviada em ${canalDestino}.`, flags: MessageFlags.Ephemeral });
        return;
      }
      if (interaction.commandName === "embed") {
        await executarEmbedPersonalizada(interaction);
        return;
      }
      if (interaction.commandName === "avaliacoes") {
        const estado = obterDadosGuildTickets(interaction.guildId);
        const avaliacoes = estado.avaliacoes;
        const total = avaliacoes.length;
        const media = total ? (avaliacoes.reduce((soma, item) => soma + item.rating, 0) / total).toFixed(2) : "0.00";
        const distribuicao = [1, 2, 3, 4, 5].map((nota) => `**${nota}⭐:** ${avaliacoes.filter((item) => item.rating === nota).length}`).join("\n");
        await interaction.reply({ embeds: [criarEmbed("⭐ AVALIAÇÕES DOS ATENDIMENTOS", `**Total de avaliações:** ${total}\n**Média geral:** ${media}/5\n\n${distribuicao}`)], flags: MessageFlags.Ephemeral });
        return;
      }
      if (interaction.commandName === "logs-tickets") {
        const numero = interaction.options.getInteger("numero", true);
        const ticket = Object.values(dadosTickets.tickets).find((item) => item.guildId === interaction.guildId && Number(item.number) === numero);
        if (!ticket) {
          await interaction.reply({ content: `Não encontrei o ticket #${String(numero).padStart(3, "0")} nos registros.`, flags: MessageFlags.Ephemeral });
          return;
        }
        const responsavelId = ticket.responsibleStaffId || ticket.claimedBy || ticket.closedBy;
        const descricao = [
          `**Jogador:** <@${ticket.ownerId}>`,
          `**Número:** #${String(ticket.number).padStart(3, "0")}`,
          `**Categoria:** ${ticket.categoryTitle || "Não informada"}`,
          `**Status:** ${ticket.status === "open" ? "Aberto" : "Fechado"}`,
          `**Staff responsável:** ${responsavelId ? `<@${responsavelId}>` : "Ainda não definido"}`,
          `**Fechado por:** ${ticket.closedBy ? `<@${ticket.closedBy}>` : "Ainda não fechado"}`,
          `**Nota:** ${ticket.rating ? `${ticket.rating}/5 ⭐` : "Ainda não avaliado"}`,
          `**Comentário:** ${ticket.ratingComment || "Sem comentário"}`,
          `**Motivo:** ${ticket.motivo || "Não informado"}`,
          `**Abertura:** ${ticket.openedAt ? `<t:${Math.floor(ticket.openedAt / 1000)}:F>` : "Não registrada"}`,
          `**Encerramento:** ${ticket.closedAt ? `<t:${Math.floor(ticket.closedAt / 1000)}:F>` : "Ainda não encerrado"}`,
        ].join("\n");
        await interaction.reply({ embeds: [criarEmbed(`📁 LOG DO TICKET #${String(numero).padStart(3, "0")}`, descricao)], flags: MessageFlags.Ephemeral });
        return;
      }
    }
    // SELEÇÃO DA CATEGORIA E FORMULÁRIO DO MOTIVO DO TICKET
    if (interaction.isStringSelectMenu() && interaction.customId === "ct_categoria") {
      const categoriaEscolhida = CATEGORIAS_TICKETS.find((c) => c.value === interaction.values[0]);
      if (!categoriaEscolhida) {
        await interaction.reply({ content: "Categoria inválida. Abra o painel novamente.", flags: MessageFlags.Ephemeral });
        return;
      }
      const modal = new ModalBuilder()
        .setCustomId(`ct_motivo_${categoriaEscolhida.value}`)
        .setTitle("Motivo de puxar o ticket");
      const motivoInput = new TextInputBuilder()
        .setCustomId("motivo")
        .setLabel("Motivo de puxar o ticket:")
        .setPlaceholder("Explique brevemente o motivo do atendimento...")
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(5)
        .setMaxLength(1000)
        .setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(motivoInput));
      await interaction.showModal(modal);
      return;
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith("ct_motivo_")) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const categoryValue = interaction.customId.replace("ct_motivo_", "");
      const motivo = interaction.fields.getTextInputValue("motivo").trim();
      const { channel, created } = await criarTicketGeral(interaction.guild, interaction.user, categoryValue, motivo);
      if (!created) {
        await interaction.editReply({ content: channel ? `⚠️ Você já tem um ticket aberto: ${channel}` : "⚠️ Você já está abrindo um ticket. Aguarde um instante." });
        return;
      }
      await interaction.editReply({ content: `✅ Seu ticket foi criado: ${channel}` });
      return;
    }
    // AVALIAÇÃO DO ATENDIMENTO RECEBIDA NO PRIVADO
    if (interaction.isButton() && interaction.customId.startsWith("ct_rate_")) {
      const partesAvaliacao = interaction.customId.split("_");
      const channelId = partesAvaliacao[2];
      const nota = Number(partesAvaliacao[3]);
      const ticket = dadosTickets.tickets[channelId];
      if (!ticket || ticket.ownerId !== interaction.user.id || !Number.isInteger(nota) || nota < 1 || nota > 5) {
        await interaction.reply({ content: "Esta avaliação não é válida para sua conta.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (ticket.rating) {
        await interaction.reply({ content: "Você já avaliou este atendimento. Obrigado!", flags: MessageFlags.Ephemeral });
        return;
      }
      const modal = new ModalBuilder()
        .setCustomId(`ct_rate_comment_${channelId}_${nota}`)
        .setTitle("Comentário da avaliação");
      const comentarioInput = new TextInputBuilder()
        .setCustomId("comentario")
        .setLabel("Comentário (opcional)")
        .setPlaceholder("Conte, se quiser, como foi seu atendimento...")
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(1000)
        .setRequired(false);
      modal.addComponents(new ActionRowBuilder().addComponents(comentarioInput));
      await interaction.showModal(modal);
      return;
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith("ct_rate_comment_")) {
      const partesAvaliacao = interaction.customId.split("_");
      const channelId = partesAvaliacao[3];
      const nota = Number(partesAvaliacao[4]);
      const ticket = dadosTickets.tickets[channelId];
      if (!ticket || ticket.ownerId !== interaction.user.id || ticket.rating || !Number.isInteger(nota) || nota < 1 || nota > 5) {
        await interaction.reply({ content: "Esta avaliação não é válida ou já foi registrada.", flags: MessageFlags.Ephemeral });
        return;
      }
      const comentario = interaction.fields.getTextInputValue("comentario").trim();
      ticket.rating = nota;
      ticket.ratingComment = comentario;
      ticket.ratedAt = Date.now();
      const responsavelId = ticket.responsibleStaffId || ticket.claimedBy || ticket.closedBy || null;
      const avaliacao = {
        ticketNumber: ticket.number,
        ownerId: ticket.ownerId,
        category: ticket.categoryTitle,
        rating: nota,
        comment: comentario,
        ratedAt: ticket.ratedAt,
        claimedBy: responsavelId,
        closedBy: ticket.closedBy || null,
      };
      const estado = obterDadosGuildTickets(ticket.guildId);
      estado.avaliacoes.push(avaliacao);
      salvarDadosTickets();
      const guild = await client.guilds.fetch(ticket.guildId).catch(() => null);
      const canalLogs = guild && obterConfigTickets(ticket.guildId)?.canalLogsId
        ? await guild.channels.fetch(obterConfigTickets(ticket.guildId).canalLogsId).catch(() => null)
        : null;
      if (canalLogs?.isTextBased()) {
        const descricaoAvaliacao = [
          `**Jogador:** <@${ticket.ownerId}>`,
          `**Ticket:** #${String(ticket.number).padStart(3, "0")}`,
          `**Categoria:** ${ticket.categoryTitle || "Não informada"}`,
          `**Staff responsável:** ${responsavelId ? `<@${responsavelId}>` : "Não informado"}`,
          `**Nota:** ${nota}/5 ⭐`,
          `**Comentário:** ${comentario || "Não deixou comentário."}`,
        ].join("\n");
        await canalLogs.send({ embeds: [criarEmbed(`⭐ NOVA AVALIAÇÃO • TICKET #${String(ticket.number).padStart(3, "0")}`, descricaoAvaliacao)] }).catch((error) => console.error("Erro ao publicar avaliação:", error));
      }
      await interaction.reply({ embeds: [criarEmbed("⭐ AVALIAÇÃO REGISTRADA!", `Obrigado por avaliar seu atendimento na **Baixada Paulista**!\n\nSua nota: **${nota}/5 estrelas**.\n${comentario ? `\n**Seu comentário:** ${comentario}` : "\nVocê optou por não deixar um comentário."}\n\nSua opinião é muito importante para nossa equipe.`)], flags: MessageFlags.Ephemeral });
      return;
    }
    // BOTÕES DE CONTROLE DO TICKET GERAL — SOMENTE STAFF
    if (interaction.isButton() && /^ct_(close|claim|notify|add|remove)_\d{17,20}$/.test(interaction.customId)) {
      const [prefixo, acaoTicket, channelId] = interaction.customId.split("_");
      const ticket = dadosTickets.tickets[channelId];
      if (!ticket || ticket.status !== "open" || interaction.channelId !== channelId) {
        await interaction.reply({ content: "Este ticket não está mais aberto ou o botão é inválido.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (!(await verificarStaffInteracao(interaction))) {
        await interaction.reply({ content: "⛔ Somente a equipe staff autorizada pode utilizar os controles do ticket.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (acaoTicket === "close") {
        await fecharTicketGeral(interaction, ticket);
        return;
      }
      if (acaoTicket === "claim") {
        if (ticket.claimedBy && ticket.claimedBy !== interaction.user.id) {
          await interaction.reply({ content: `Este ticket já foi assumido por <@${ticket.claimedBy}>.`, flags: MessageFlags.Ephemeral });
          return;
        }
        if (ticket.claimedBy === interaction.user.id) {
          await interaction.reply({ content: "Você já assumiu este ticket.", flags: MessageFlags.Ephemeral });
          return;
        }
        ticket.claimedBy = interaction.user.id;
        ticket.claimedAt = Date.now();
        salvarDadosTickets();
        await interaction.reply({ content: `🙋‍♂️ Ticket assumido por: <@${interaction.user.id}>`, allowedMentions: { users: [interaction.user.id] } });
        return;
      }
      if (acaoTicket === "notify") {
        const restante = COOLDOWN_NOTIFICACAO - (Date.now() - (ticket.lastNotifiedAt || 0));
        if (restante > 0) {
          const minutos = Math.ceil(restante / 60000);
          await interaction.reply({ content: `⏳ Aguarde **${minutos} minuto(s)** para notificar este jogador novamente. O intervalo é de 5 minutos.`, flags: MessageFlags.Ephemeral });
          return;
        }
        const member = await interaction.guild.members.fetch(ticket.ownerId).catch(() => null);
        if (!member) {
          await interaction.reply({ content: "Não consegui localizar o jogador no servidor.", flags: MessageFlags.Ephemeral });
          return;
        }
        const link = `https://discord.com/channels/${interaction.guildId}/${channelId}`;
        try {
          await member.send({
            content: `<@${ticket.ownerId}>`,
            embeds: [criarEmbed("🔔 BAIXADA PAULISTA | NOTIFICAÇÃO DE ATENDIMENTO", [
              `Olá! ${member.user.username} 👋`,
              "",
              "Um membro da nossa equipe de **STAFF** está solicitando sua presença no ticket de atendimento.",
              "",
              "📩 **O que fazer?**",
              `Acesse seu ticket aqui: ${link}, verifique as mensagens enviadas pelo responsável pelo atendimento.`,
              "",
              "⚠️ Pedimos que compareça o mais breve possível para dar continuidade ao seu atendimento. Caso contrário, seu ticket poderá ser encerrado por inatividade!",
              "",
              "💜 **Baixada Paulista**",
              "*Nossa equipe está à disposição para ajudar!*",
            ].join("\n"))],
            allowedMentions: { users: [ticket.ownerId] },
          });
        } catch {
          await interaction.reply({ content: "Não foi possível enviar a DM. O jogador pode estar com as mensagens privadas fechadas. O cooldown não foi iniciado.", flags: MessageFlags.Ephemeral });
          return;
        }
        ticket.lastNotifiedAt = Date.now();
        salvarDadosTickets();
        await interaction.reply({ content: "🔔 Notificação enviada ao jogador. Você poderá notificá-lo novamente em 5 minutos.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (acaoTicket === "add" || acaoTicket === "remove") {
        const modal = new ModalBuilder().setCustomId(`ct_member_${acaoTicket}_${channelId}`).setTitle(acaoTicket === "add" ? "Adicionar membro ao ticket" : "Remover membro do ticket");
        const userInput = new TextInputBuilder().setCustomId("usuario").setLabel("ID ou menção do usuário").setPlaceholder("Exemplo: 123456789012345678 ou @usuário").setStyle(TextInputStyle.Short).setMinLength(17).setMaxLength(25).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(userInput));
        await interaction.showModal(modal);
        return;
      }
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith("ct_member_")) {
      const [, , acao, channelId] = interaction.customId.split("_");
      const ticket = dadosTickets.tickets[channelId];
      if (!ticket || ticket.status !== "open") {
        await interaction.reply({ content: "Este ticket não está mais aberto.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (!(await verificarStaffInteracao(interaction))) {
        await interaction.reply({ content: "⛔ Somente a equipe staff pode alterar os membros do ticket.", flags: MessageFlags.Ephemeral });
        return;
      }
      const userId = extrairIdUsuario(interaction.fields.getTextInputValue("usuario"));
      if (!userId) {
        await interaction.reply({ content: "ID inválido. Informe o ID ou mencione o usuário.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (userId === ticket.ownerId) {
        await interaction.reply({ content: "O criador do ticket não pode ser adicionado ou removido por este controle.", flags: MessageFlags.Ephemeral });
        return;
      }
      const member = await interaction.guild.members.fetch(userId).catch(() => null);
      if (!member) {
        await interaction.reply({ content: "Esse usuário não está neste servidor.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (acao === "add") {
        await interaction.channel.permissionOverwrites.edit(userId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true, EmbedLinks: true });
        ticket.addedMembers = [...new Set([...(ticket.addedMembers || []), userId])];
        salvarDadosTickets();
        await interaction.reply({ content: `➕ ${member} foi adicionado ao ticket.`, flags: MessageFlags.Ephemeral });
      } else {
        if (!(ticket.addedMembers || []).includes(userId)) {
          await interaction.reply({ content: "Esse membro não foi adicionado pelo sistema a este ticket.", flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.channel.permissionOverwrites.delete(userId).catch(() => {});
        ticket.addedMembers = ticket.addedMembers.filter((id) => id !== userId);
        salvarDadosTickets();
        await interaction.reply({ content: `➖ ${member} foi removido do ticket.`, flags: MessageFlags.Ephemeral });
      }
      return;
    }
    if (
      interaction.isButton() &&
      interaction.customId === "abrir_whitelist"
    ) {
      await interaction.deferReply({
        flags: MessageFlags.Ephemeral,
      });
      const { channel, created } = await criarTicket(
        interaction.guild,
        interaction.user
      );
      if (!created) {
        await interaction.editReply({
          content: `⚠️ Você já possui um ticket aberto: ${channel}`,
        });
        return;
      }
      const instrucoes = criarEmbed(
        "VERIFICAÇÃO DE CONTA",
        [
          `Olá, <@${interaction.user.id}>!`,
          "",
          "Para continuar seu recrutamento, precisamos confirmar sua conta Roblox.",
          "",
          "### SIGA AS INSTRUÇÕES",
          "",
          "1. Localize o bot Bloxlink no servidor.",
          "2. Utilize o comando **/verify** do Bloxlink.",
          "3. Conclua a vinculação da sua conta Roblox.",
          "4. Aguarde nossa confirmação automática neste ticket.",
          "",
          "⏳ Você tem **5 minutos** para concluir a verificação.",
          "Após a confirmação, você deverá reagir à mensagem indicada para iniciar o questionário.",
        ].join("\n")
      );
      await channel.send({
        content: `<@${interaction.user.id}>`,
        embeds: [instrucoes],
        allowedMentions: {
          users: [interaction.user.id],
        },
      });
      await interaction.editReply({
        content: `✅ Seu ticket foi criado: ${channel}`,
      });
      iniciarVerificacao(
        channel,
        interaction.user.id,
        Date.now()
      );
      return;
    }
    if (
      interaction.isButton() &&
      (
        interaction.customId.startsWith("wl_aprovar_") ||
        interaction.customId.startsWith("wl_reprovar_")
      )
    ) {
      const partes = interaction.customId.split("_");
      const acao = partes[1];
      const userId = partes[2];
      const reviewMessageId = partes[3];
      if (
        !userId ||
        !reviewMessageId ||
        !/^\d+$/.test(userId) ||
        !/^\d+$/.test(reviewMessageId)
      ) {
        await interaction.reply({
          content: "Este botão é antigo ou inválido. Solicite uma nova análise.",
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      await decidirInscricao(
        interaction,
        acao === "aprovar",
        userId,
        reviewMessageId
      );
      return;
    }
  } catch (error) {
    console.error("Erro na interação:", error);
    const mensagem =
      "✖️ Ocorreu um erro. Verifique as permissões do bot e tente novamente.";
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({
        content: mensagem,
      }).catch(() => {});
    } else {
      await interaction.reply({
        content: mensagem,
        flags: MessageFlags.Ephemeral,
      }).catch(() => {});
    }
  }
});
// ======================================================
// LOGIN
// ======================================================
client.login(TOKEN);
