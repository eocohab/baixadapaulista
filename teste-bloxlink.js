
require("dotenv").config();

const Bloxlink = require("bloxlink-api-sdk");

const bloxlink = new Bloxlink.GuildAPIClient({
    apiKey: process.env.BLOXLINK_API_KEY,
    guildId: process.env.GUILD_ID
});

async function testar() {
    try {
        console.log("================================");
        console.log(" TESTE DE CONEXÃO BLOXLINK");
        console.log("================================");

        const discordId = "1434402506506768476";

        const resposta = await bloxlink.discordToRoblox(discordId);

        console.log("Resposta da API:");
        console.log(resposta);

    } catch (erro) {
        console.error("Erro ao consultar Bloxlink:");
        console.error(erro.message);
    }
}

testar();
