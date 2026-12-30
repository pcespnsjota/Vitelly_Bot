require("dotenv").config();

const {
  Client, GatewayIntentBits, Partials, REST, Routes,
  SlashCommandBuilder, PermissionFlagsBits, ChannelType,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder,
  TextInputStyle, EmbedBuilder, AttachmentBuilder
} = require("discord.js");
const transcripts = require("discord-html-transcripts");

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID; // opcional: registra comandos só neste servidor para atualizar mais rápido
if (!TOKEN || !CLIENT_ID) {
  console.error("Preencha DISCORD_TOKEN e CLIENT_ID no arquivo .env");
  process.exit(1);
}

const fs = require("node:fs");
const path = require("node:path");
const DB_FILE = path.join(__dirname, "bot-data.json");
const emptyData = () => ({ settings: {}, categories: [], tickets: [], nextCategoryId: 1 });
let data;
try {
  data = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, "utf8")) : emptyData();
} catch (error) {
  console.error("Não foi possível ler bot-data.json. Verifique se o arquivo contém JSON válido.", error);
  data = emptyData();
}
function saveData() {
  const temp = DB_FILE + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(data, null, 2));
  fs.renameSync(temp, DB_FILE);
}
function getSettings(guildId) {
  return data.settings[guildId] || null;
}
function getCategories(guildId) {
  return data.categories.filter(c => c.guild_id === guildId).sort((a,b) => a.id-b.id);
}
function getTicket(channelId, guildId) {
  return data.tickets.find(t => t.channel_id === channelId && (!guildId || t.guild_id === guildId)) || null;
}
function addCategory(guildId, name, description, emoji) {
  const id = data.nextCategoryId++;
  data.categories.push({ id, guild_id: guildId, name, description, emoji });
  saveData();
  return id;
}
function updateCategory(id, guildId, values) {
  const item = data.categories.find(c => c.id === id && c.guild_id === guildId);
  if (!item) return false;
  Object.assign(item, values);
  saveData();
  return true;
}
function removeCategory(id, guildId) {
  const before = data.categories.length;
  data.categories = data.categories.filter(c => !(c.id === id && c.guild_id === guildId));
  saveData();
  return before !== data.categories.length;
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
  partials: [Partials.Channel]
});

const commands = [
  new SlashCommandBuilder()
    .setName("ticket-configurar")
    .setDescription("Configura os canais e o cargo da equipe de atendimento.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName("canal_painel").setDescription("Canal onde ficará o painel").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addChannelOption(o => o.setName("canal_logs").setDescription("Canal que receberá os transcripts").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addRoleOption(o => o.setName("cargo_suporte").setDescription("Cargo que poderá atender os tickets").setRequired(false)),
  new SlashCommandBuilder().setName("ticket-painel-editar").setDescription("Edita o texto do painel de tickets.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o => o.setName("titulo").setDescription("Título do painel").setRequired(true).setMaxLength(256))
    .addStringOption(o => o.setName("descricao").setDescription("Descrição do painel").setRequired(true).setMaxLength(4000))
    .addStringOption(o => o.setName("botao").setDescription("Texto do botão").setRequired(true).setMaxLength(80)),
  new SlashCommandBuilder().setName("ticket-categoria-adicionar").setDescription("Adiciona uma categoria ao painel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o => o.setName("nome").setDescription("Nome da categoria").setRequired(true).setMaxLength(90))
    .addStringOption(o => o.setName("descricao").setDescription("Descrição da categoria").setRequired(true).setMaxLength(100))
    .addStringOption(o => o.setName("emoji").setDescription("Emoji da categoria").setRequired(false).setMaxLength(32)),
  new SlashCommandBuilder().setName("ticket-categoria-editar").setDescription("Edita uma categoria existente.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addIntegerOption(o => o.setName("id").setDescription("ID da categoria").setRequired(true))
    .addStringOption(o => o.setName("nome").setDescription("Novo nome").setRequired(false).setMaxLength(90))
    .addStringOption(o => o.setName("descricao").setDescription("Nova descrição").setRequired(false).setMaxLength(100))
    .addStringOption(o => o.setName("emoji").setDescription("Novo emoji").setRequired(false).setMaxLength(32)),
  new SlashCommandBuilder().setName("ticket-categoria-remover").setDescription("Remove uma categoria do painel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addIntegerOption(o => o.setName("id").setDescription("ID da categoria").setRequired(true)),
  new SlashCommandBuilder().setName("ticket-categorias").setDescription("Mostra as categorias cadastradas."),
  new SlashCommandBuilder().setName("ticket-painel-enviar").setDescription("Envia ou atualiza o painel no canal configurado.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName("embed").setDescription("Cria um embed com várias imagens.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName("titulo").setDescription("Título").setRequired(false).setMaxLength(256))
    .addStringOption(o => o.setName("descricao").setDescription("Descrição").setRequired(false).setMaxLength(4000))
    .addStringOption(o => o.setName("cor").setDescription("Cor hexadecimal, exemplo #00ff88").setRequired(false).setMaxLength(7))
    .addStringOption(o => o.setName("rodape").setDescription("Texto do rodapé").setRequired(false).setMaxLength(2048))
    .addStringOption(o => o.setName("urls").setDescription("Links de imagens separados por espaço ou vírgula").setRequired(false).setMaxLength(1900))
    .addAttachmentOption(o => o.setName("imagem1").setDescription("Imagem anexada 1").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem2").setDescription("Imagem anexada 2").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem3").setDescription("Imagem anexada 3").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem4").setDescription("Imagem anexada 4").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem5").setDescription("Imagem anexada 5").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem6").setDescription("Imagem anexada 6").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem7").setDescription("Imagem anexada 7").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem8").setDescription("Imagem anexada 8").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem9").setDescription("Imagem anexada 9").setRequired(false))
    .addAttachmentOption(o => o.setName("imagem10").setDescription("Imagem anexada 10").setRequired(false))
];

function isAdmin(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
}
function ticketPanel(settings, categories) {
  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setTitle(settings?.panel_title || "Central de Atendimento")
    .setDescription(settings?.panel_description || "Selecione uma categoria abaixo.");
  if (!categories.length) embed.addFields({ name: "Sem categorias", value: "Um administrador precisa cadastrar uma categoria." });
  const rows = [];
  if (categories.length) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId("ticket_category_select")
      .setPlaceholder("Selecione o motivo do atendimento")
      .addOptions(categories.slice(0, 25).map(c => ({
        label: c.name.slice(0, 100),
        description: c.description.slice(0, 100),
        value: String(c.id),
        emoji: c.emoji || "🎫"
      })));
    rows.push(new ActionRowBuilder().addComponents(menu));
  }
  return { embeds: [embed], components: rows };
}

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  const body = commands.map(c => c.toJSON());
  if (GUILD_ID) {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body });
    console.log("Comandos registrados no servidor de teste.");
  } else {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
    console.log("Comandos globais registrados (podem demorar para aparecer).");
  }
}

client.once("ready", () => console.log(`Bot online: ${client.user.tag}`));

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const { commandName } = interaction;
      const guildId = interaction.guildId;

      if (commandName === "ticket-configurar") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Apenas administradores podem configurar.", ephemeral: true });
        const panel = interaction.options.getChannel("canal_painel");
        const logs = interaction.options.getChannel("canal_logs");
        const role = interaction.options.getRole("cargo_suporte");
        data.settings[guildId] = {
          ...(getSettings(guildId) || {}),
          guild_id: guildId,
          panel_channel_id: panel.id,
          log_channel_id: logs.id,
          support_role_id: role?.id || null,
          panel_title: getSettings(guildId)?.panel_title || "Central de Atendimento",
          panel_description: getSettings(guildId)?.panel_description || "Selecione uma categoria abaixo para abrir um atendimento.",
          panel_button_label: getSettings(guildId)?.panel_button_label || "Abrir atendimento"
        };
        saveData();
        return interaction.reply({ content: `Configuração salva!\nPainel: ${panel}\nLogs: ${logs}\nSuporte: ${role || "Não definido"}`, ephemeral: true });
      }

      if (commandName === "ticket-painel-editar") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Apenas administradores podem editar.", ephemeral: true });
        const s = getSettings(guildId);
        if (!s) return interaction.reply({ content: "Use /ticket-configurar primeiro.", ephemeral: true });
        data.settings[guildId] = {
          ...s,
          panel_title: interaction.options.getString("titulo"),
          panel_description: interaction.options.getString("descricao"),
          panel_button_label: interaction.options.getString("botao")
        };
        saveData();
        return interaction.reply({ content: "Texto do painel atualizado. Use /ticket-painel-enviar para publicar a versão atualizada.", ephemeral: true });
      }

      if (commandName === "ticket-categoria-adicionar") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Apenas administradores podem fazer isso.", ephemeral: true });
        const count = getCategories(guildId).length;
        if (count >= 25) return interaction.reply({ content: "O Discord permite até 25 opções neste menu. Remova uma categoria antes de adicionar outra.", ephemeral: true });
        const name = interaction.options.getString("nome");
        const desc = interaction.options.getString("descricao");
        const emoji = interaction.options.getString("emoji") || "🎫";
        const id = addCategory(guildId, name, desc, emoji);
        return interaction.reply({ content: `Categoria **${name}** adicionada. ID: **${id}**`, ephemeral: true });
      }

      if (commandName === "ticket-categoria-editar") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Apenas administradores podem fazer isso.", ephemeral: true });
        const id = interaction.options.getInteger("id");
        const old = getCategories(guildId).find(c => c.id === id);
        if (!old) return interaction.reply({ content: "Categoria não encontrada.", ephemeral: true });
        const name = interaction.options.getString("nome") ?? old.name;
        const desc = interaction.options.getString("descricao") ?? old.description;
        const emoji = interaction.options.getString("emoji") ?? old.emoji;
        updateCategory(id, guildId, { name, description: desc, emoji });
        return interaction.reply({ content: `Categoria **${id}** atualizada.`, ephemeral: true });
      }

      if (commandName === "ticket-categoria-remover") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Apenas administradores podem fazer isso.", ephemeral: true });
        const id = interaction.options.getInteger("id");
        const removed = removeCategory(id, guildId);
        return interaction.reply({ content: removed ? `Categoria **${id}** removida.` : "Categoria não encontrada.", ephemeral: true });
      }

      if (commandName === "ticket-categorias") {
        const cats = getCategories(guildId);
        return interaction.reply({ content: cats.length ? cats.map(c => `**${c.id}** — ${c.emoji} ${c.name}: ${c.description}`).join("\n") : "Nenhuma categoria cadastrada.", ephemeral: true });
      }

      if (commandName === "ticket-painel-enviar") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Apenas administradores podem fazer isso.", ephemeral: true });
        const s = getSettings(guildId);
        if (!s?.panel_channel_id) return interaction.reply({ content: "Configure primeiro com /ticket-configurar.", ephemeral: true });
        const channel = await interaction.guild.channels.fetch(s.panel_channel_id).catch(() => null);
        if (!channel) return interaction.reply({ content: "Não encontrei o canal do painel. Rode /ticket-configurar novamente.", ephemeral: true });
        const cats = getCategories(guildId);
        await channel.send(ticketPanel(s, cats));
        return interaction.reply({ content: `Painel enviado em ${channel}.`, ephemeral: true });
      }

      if (commandName === "embed") {
        const title = interaction.options.getString("titulo");
        const description = interaction.options.getString("descricao");
        const colorText = interaction.options.getString("cor") || "#2ecc71";
        const footer = interaction.options.getString("rodape");
        let color = 0x2ecc71;
        if (/^#[0-9a-fA-F]{6}$/.test(colorText)) color = parseInt(colorText.slice(1), 16);
        else if (interaction.options.getString("cor")) return interaction.reply({ content: "Cor inválida. Use o formato #00ff88.", ephemeral: true });

        const urlsText = interaction.options.getString("urls") || "";
        const urls = urlsText.split(/[,\s]+/).map(x => x.trim()).filter(Boolean);
        const attachments = [];
        for (let i = 1; i <= 10; i++) {
          const a = interaction.options.getAttachment(`imagem${i}`);
          if (a) attachments.push(a);
        }
        const all = [
          ...urls.map((url, i) => ({ url, name: `imagem-link-${i + 1}` })),
          ...attachments.map((a, i) => ({ url: a.url, name: a.name || `imagem-arquivo-${i + 1}` }))
        ];
        if (!title && !description && !all.length) {
          return interaction.reply({ content: "Informe pelo menos um título, descrição ou imagem.", ephemeral: true });
        }
        if (all.some(x => !/^https?:\/\//i.test(x.url))) {
          return interaction.reply({ content: "Um dos links de imagem não é uma URL HTTP/HTTPS válida.", ephemeral: true });
        }
        await interaction.deferReply({ ephemeral: true });
        const chunks = all.length ? Array.from({ length: Math.ceil(all.length / 10) }, (_, i) => all.slice(i * 10, i * 10 + 10)) : [[]];
        for (let i = 0; i < chunks.length; i++) {
          const embed = new EmbedBuilder().setColor(color);
          if (title) embed.setTitle(title);
          if (description && i === 0) embed.setDescription(description);
          if (footer && i === 0) embed.setFooter({ text: footer });
          if (chunks[i].length) {
            embed.setImage(chunks[i][0].url);
            const extra = chunks[i].slice(1).map((item, n) =>
              new EmbedBuilder().setColor(color).setImage(item.url)
            );
            await interaction.channel.send({ embeds: [embed, ...extra] });
          } else {
            await interaction.channel.send({ embeds: [embed] });
          }
        }
        return interaction.editReply({ content: `Embed enviado com ${all.length} imagem(ns).` });
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "ticket_category_select") {
      const s = getSettings(interaction.guildId);
      const categoryId = Number(interaction.values[0]);
      const category = getCategories(interaction.guildId).find(c => c.id === categoryId);
      if (!category) return interaction.reply({ content: "Essa categoria não está mais disponível. Peça para a equipe atualizar o painel.", ephemeral: true });

      const existing = data.tickets.find(t => t.guild_id === interaction.guildId && t.owner_id === interaction.user.id && !t.closed);
      if (existing) return interaction.reply({ content: `Você já possui um ticket aberto: <#${existing.channel_id}>`, ephemeral: true });

      await interaction.deferReply({ ephemeral: true });
      const safeName = interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 18) || "usuario";
      const overwrites = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.AttachFiles] }
      ];
      if (s?.support_role_id) overwrites.push({ id: s.support_role_id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
      const channel = await interaction.guild.channels.create({
        name: `ticket-${safeName}`,
        type: ChannelType.GuildText,
        topic: `Ticket de ${interaction.user.tag} | categoria ${category.name} | dono ${interaction.user.id}`,
        permissionOverwrites: overwrites
      });
      data.tickets.push({ channel_id: channel.id, guild_id: interaction.guildId, owner_id: interaction.user.id, category_id: category.id, claimed_by: null, closed: 0 });
      saveData();

      const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle(`${category.emoji} ${category.name}`)
        .setDescription(`Olá ${interaction.user}! Explique seu pedido e aguarde a equipe.\n\n**Categoria:** ${category.name}\n**Responsável:** Ainda não assumido.`);
      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ticket_claim").setLabel("Assumir").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("ticket_close").setLabel("Fechar ticket").setStyle(ButtonStyle.Danger)
      );
      await channel.send({ content: `${interaction.user}${s?.support_role_id ? ` <@&${s.support_role_id}>` : ""}`, embeds: [embed], components: [buttons] });
      return interaction.editReply({ content: `Seu ticket foi criado: ${channel}` });
    }

    if (interaction.isButton() && ["ticket_claim", "ticket_close", "ticket_reopen"].includes(interaction.customId)) {
      const ticket = getTicket(interaction.channelId, interaction.guildId);
      if (!ticket) return interaction.reply({ content: "Este canal não está registrado como ticket.", ephemeral: true });
      const s = getSettings(interaction.guildId);
      const isSupport = isAdmin(interaction) || (s?.support_role_id && interaction.member.roles.cache.has(s.support_role_id));
      if (interaction.customId === "ticket_claim") {
        if (!isSupport) return interaction.reply({ content: "Somente a equipe de suporte pode assumir tickets.", ephemeral: true });
        ticket.claimed_by = interaction.user.id;
        saveData();
        return interaction.reply({ content: `Ticket assumido por ${interaction.user}.` });
      }

      if (interaction.customId === "ticket_close") {
        if (interaction.user.id !== ticket.owner_id && !isSupport) return interaction.reply({ content: "Somente o autor do ticket ou a equipe pode fechá-lo.", ephemeral: true });
        if (ticket.closed) return interaction.reply({ content: "Este ticket já está fechado.", ephemeral: true });
        await interaction.deferReply();
        const logChannel = s?.log_channel_id ? await interaction.guild.channels.fetch(s.log_channel_id).catch(() => null) : null;
        let transcriptFile = null;
        try {
          transcriptFile = await transcripts.createTranscript(interaction.channel, {
            limit: -1,
            filename: `transcript-${interaction.channel.id}.html`,
            saveImages: true,
            poweredBy: false
          });
        } catch (err) {
          console.error("Falha ao gerar transcript:", err);
        }
        if (logChannel && transcriptFile) {
          const logEmbed = new EmbedBuilder()
            .setColor(0xe67e22)
            .setTitle("Transcript de ticket")
            .addFields(
              { name: "Canal", value: `${interaction.channel.name} (${interaction.channel.id})`, inline: true },
              { name: "Autor", value: `<@${ticket.owner_id}>`, inline: true },
              { name: "Fechado por", value: `${interaction.user}`, inline: true },
              { name: "Categoria", value: String(ticket.category_id || "Não informada"), inline: true }
            )
            .setTimestamp();
          await logChannel.send({ embeds: [logEmbed], files: [transcriptFile] }).catch(console.error);
        } else if (!logChannel) {
          await interaction.followUp({ content: "Aviso: canal de logs não configurado ou não encontrado; transcript não foi enviado.", ephemeral: true }).catch(() => {});
        }
        ticket.closed = 1;
        saveData();
        await interaction.channel.permissionOverwrites.edit(ticket.owner_id, { SendMessages: false });
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("ticket_reopen").setLabel("Reabrir").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("ticket_delete").setLabel("Excluir canal").setStyle(ButtonStyle.Danger)
        );
        return interaction.editReply({ content: "Ticket fechado. O transcript foi enviado ao canal de logs quando configurado.", components: [row] });
      }

      if (interaction.customId === "ticket_reopen") {
        if (!isSupport) return interaction.reply({ content: "Somente a equipe pode reabrir o ticket.", ephemeral: true });
        ticket.closed = 0;
        saveData();
        await interaction.channel.permissionOverwrites.edit(ticket.owner_id, { SendMessages: true, ViewChannel: true });
        return interaction.reply({ content: `Ticket reaberto por ${interaction.user}.` });
      }
    }

    if (interaction.isButton() && interaction.customId === "ticket_delete") {
      const ticket = getTicket(interaction.channelId);
      const s = getSettings(interaction.guildId);
      const isSupport = isAdmin(interaction) || (s?.support_role_id && interaction.member.roles.cache.has(s.support_role_id));
      if (!ticket || !isSupport) return interaction.reply({ content: "Somente a equipe pode excluir este canal.", ephemeral: true });
      await interaction.reply({ content: "Canal será excluído em 5 segundos.", ephemeral: true });
      setTimeout(async () => {
        data.tickets = data.tickets.filter(t => t.channel_id !== interaction.channelId);
        saveData();
        await interaction.channel.delete("Ticket encerrado e removido").catch(console.error);
      }, 5000);
    }
  } catch (error) {
    console.error(error);
    const msg = "Ocorreu um erro ao executar essa ação. Confira as permissões do bot e os logs do terminal.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
    }
  }
});

(async () => {
  await registerCommands();
  await client.login(TOKEN);
})();
