require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });
const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../src/db');
const { reaisToCents } = require('../src/utils');

// ATENÇÃO: preços e vagas abaixo são VALORES DE EXEMPLO, a confirmar pela
// empresa antes de divulgar. O aviso "exemplo" fica ligado nas configurações
// até ser desligado no admin.
const TRIPS = [
  { slug: 'barco-rio', nome: 'Passeio de barco no Rio de Janeiro', local: 'Baía de Guanabara · RJ', tipo: 'passeio',
    inicio: '2026-12-26', fim: '2026-12-26', duracao: '1 dia',
    desc: 'Para fechar o ano navegando: o Rio visto da água, com a turma reunida e os cartões-postais da cidade desfilando pela baía.',
    caracteristicas: ['Passeio de barco em grupo', 'Vista do Pão de Açúcar', 'Parada para banho (conforme condições do mar)'],
    incluso: 'Passeio de barco e acompanhamento da equipe DumasTrekk.',
    naoIncluso: 'Alimentação, bebidas e transporte até o ponto de encontro.',
    nivel: 'Leve', vagasTotal: 40, vagasRestantes: 40,
    encontro: 'A confirmar pela equipe no WhatsApp',
    levar: 'Roupa de banho, protetor solar, boné e garrafa de água.',
    preco: 180, img: '/assets/img-015e486b811d.jpg', status: 'abertas' },
  { slug: 'atacama-uyuni', nome: 'Atacama + Uyuni', local: 'Chile e Bolívia', tipo: 'viagem',
    inicio: '2027-01-13', fim: '2027-01-22', duracao: '10 dias',
    desc: 'Dez dias entre o deserto do Atacama e o Salar de Uyuni — a grande expedição internacional do verão. Corre que está acabando!',
    caracteristicas: ['Salar de Uyuni', 'Deserto do Atacama', 'Lagoas coloridas e vulcões', 'Céu estrelado'],
    incluso: 'Roteiro em grupo com acompanhamento da equipe (detalhes completos com a DumasTrekk).',
    naoIncluso: 'Passagens aéreas, alimentação não citada no roteiro e despesas pessoais.',
    nivel: 'Moderado', vagasTotal: 20, vagasRestantes: 4,
    encontro: 'A confirmar pela equipe no WhatsApp',
    levar: 'Roupas de frio para altitude, protetor solar, óculos de sol e documentos de viagem.',
    preco: 8500, img: '/assets/img-136c8abe4ccf.jpg', status: 'ultimas' },
  { slug: 'tijuca', nome: 'Circuito de Cachoeiras do Parque Nacional da Tijuca', local: 'Rio de Janeiro · RJ', tipo: 'trilha',
    inicio: '2027-01-30', fim: '2027-01-30', duracao: '1 dia',
    desc: 'Um dia de trilha e banho de cachoeira na maior floresta urbana do país, sem sair do Rio de Janeiro.',
    caracteristicas: ['Circuito de cachoeiras', 'Trilha na mata atlântica', 'Banho de cachoeira'],
    incluso: 'Trilha guiada em grupo com a equipe DumasTrekk.',
    naoIncluso: 'Alimentação e transporte até o ponto de encontro.',
    nivel: 'Leve a moderado', vagasTotal: 25, vagasRestantes: 25,
    encontro: 'A confirmar pela equipe no WhatsApp',
    levar: 'Tênis ou bota de trilha, roupa de banho, repelente e garrafa de água.',
    preco: 150, img: '/assets/img-db49e1f93710.jpg', status: 'abertas' },
  { slug: 'carnamato', nome: 'Carnamato na Serra da Canastra', local: 'Serra da Canastra · MG', tipo: 'viagem',
    inicio: '2027-02-05', fim: '2027-02-09', duracao: '5 dias',
    desc: 'O carnaval de quem prefere cachoeira a bloquinho: cinco dias na Serra da Canastra, entre quedas d\'água e campos de altitude.',
    caracteristicas: ['Cachoeira Casca d\'Anta', 'Nascente do rio São Francisco', 'Campos de altitude', 'Carnaval na natureza'],
    incluso: 'Roteiro em grupo com acompanhamento da equipe (detalhes completos com a DumasTrekk).',
    naoIncluso: 'Alimentação não citada no roteiro e despesas pessoais.',
    nivel: 'Moderado', vagasTotal: 20, vagasRestantes: 20,
    encontro: 'A confirmar pela equipe no WhatsApp',
    levar: 'Roupa de banho, calçado de trilha, protetor solar e mochila de ataque.',
    preco: 1450, img: '/assets/img-6dcbfed45ff7.jpg', status: 'abertas' },
];

const PRODUCTS = [
  { slug: 'mochila', nome: 'Mochila de trilha DumasTrekk', preco: 249.90, variacoes: ['Verde'], img: '/assets/img-02d6a808d30b.jpg',
    desc: 'Mochila de ataque para trilhas e viagens em grupo, com a logo oficial bordada em patch circular.' },
  { slug: 'bone', nome: 'Boné trucker DumasTrekk', preco: 79.90, variacoes: ['Preto'], img: '/assets/img-96e0e4bacf8c.jpg',
    desc: 'Boné trucker preto com patch da logo oficial. Proteção e estilo para qualquer trilha.' },
  { slug: 'camisa-dry', nome: 'Camisa dry-fit manga longa', preco: 119.90, variacoes: ['P', 'M', 'G', 'GG'], img: '/assets/img-1c4a2b84798b.jpg',
    desc: 'Camisa leve de secagem rápida, ideal para trilhas, cachoeiras e dias de sol forte.' },
  { slug: 'camiseta', nome: 'Camiseta DumasTrekk', preco: 89.90, variacoes: ['P', 'M', 'G', 'GG'], img: '/assets/img-9cb6d79fda06.jpg',
    desc: 'Camiseta verde com a logo oficial no peito — o uniforme não oficial da turma.' },
  { slug: 'garrafa', nome: 'Garrafa térmica DumasTrekk', preco: 99.90, variacoes: ['Preta'], img: '/assets/img-9a9b9973d434.jpg',
    desc: 'Garrafa térmica em aço inox para manter a água gelada do início ao fim da trilha.' },
  { slug: 'caneca', nome: 'Caneca esmaltada DumasTrekk', preco: 49.90, variacoes: ['Branca'], img: '/assets/img-2e2bdfa37252.jpg',
    desc: 'Caneca esmaltada branca com a logo oficial, pronta para o café do acampamento.' },
  { slug: 'bandana', nome: 'Bandana / buff topográfico', preco: 39.90, variacoes: ['Laranja/verde'], img: '/assets/img-9a2796f55aee.jpg',
    desc: 'Buff multiuso com estampa topográfica laranja e verde e a logo oficial.' },
  { slug: 'meias', nome: 'Meias de trekking DumasTrekk', preco: 44.90, variacoes: ['34–38', '39–43'], img: '/assets/img-e8fbb2a474bd.jpg',
    desc: 'Par de meias de trekking acolchoadas, para terminar a trilha com o pé inteiro.' },
];

const SETTINGS = {
  whatsapp: '5521981895041',
  email: 'dumastrekk@gmail.com',
  sinalPct: 30,
  mpLinkGeral: '',
  valoresExemplo: true,
};

(async () => {
  try {
    await withTransaction(async (client) => {
      for (const [key, value] of Object.entries(SETTINGS)) {
        await client.query(
          'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
          [key, JSON.stringify(value)]
        );
      }
      for (const t of TRIPS) {
        await client.query(
          `INSERT INTO trips (slug, name, location, type, start_date, end_date, duration,
             description, features, included, not_included, difficulty, seats_total,
             seats_remaining, meeting_point, what_to_bring, price_cents, image_url, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
           ON CONFLICT (slug) DO NOTHING`,
          [t.slug, t.nome, t.local, t.tipo, t.inicio, t.fim, t.duracao, t.desc,
           JSON.stringify(t.caracteristicas), t.incluso, t.naoIncluso, t.nivel,
           t.vagasTotal, t.vagasRestantes, t.encontro, t.levar,
           reaisToCents(t.preco), t.img, t.status]
        );
      }
      let order = 0;
      for (const p of PRODUCTS) {
        order += 1;
        await client.query(
          `INSERT INTO products (slug, name, description, price_cents, variations, image_url, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (slug) DO NOTHING`,
          [p.slug, p.nome, p.desc, reaisToCents(p.preco), JSON.stringify(p.variacoes), p.img, order]
        );
      }

      const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
      const password = process.env.ADMIN_PASSWORD || '';
      if (email && password) {
        if (password === 'troque-esta-senha') {
          console.warn('[seed] AVISO: ADMIN_PASSWORD ainda é a senha de exemplo do .env.example. Troque antes de divulgar o site!');
        }
        const hash = await bcrypt.hash(password, 10);
        await client.query(
          `INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)
           ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()`,
          [email, hash]
        );
        console.log(`Admin pronto: ${email} (senha definida no .env).`);
      } else {
        console.warn('[seed] ADMIN_EMAIL/ADMIN_PASSWORD não definidos — nenhum admin criado.');
      }
    });
    console.log('Seed concluído (idempotente): 4 saídas, 8 produtos e configurações.');
    console.log('Lembrete: preços e vagas são EXEMPLOS a confirmar no admin.');
  } catch (err) {
    console.error('Falha no seed:', err.message);
    console.error('Rode antes: npm run db:migrate');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
