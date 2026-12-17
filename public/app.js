
(function(){
"use strict";
var WA = "https://wa.me/5521981895041?text=";
function waLink(msg){ return (typeof DATA !== "undefined" && DATA && DATA.settings) ? waMsg(msg) : WA + encodeURIComponent(msg); }
function esc(s){ return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
function safeUrl(u){
  if(!u) return "";
  try{
    var parsed = new URL(String(u).trim(), window.location.origin);
    var isHttps = parsed.protocol === "https:";
    var isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    return (isHttps || isLocalHttp) ? parsed.href : "";
  }catch(e){ return ""; }
}
function norm(s){ return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); }

/* ---------------- dados ---------------- */
var DESTINOS = [
 {id:"lencois",nome:"Lençóis Maranhenses",local:"Maranhão · Brasil",cats:["brasil","praia","aguas"],img:"/assets/img-8337ecf3c7e0.jpg",
  alt:"Lagoas azuis entre dunas de areia branca nos Lençóis Maranhenses",
  desc:"Um deserto de dunas brancas que, na época das chuvas, se enche de lagoas de água cristalina. Caminhar entre a areia e mergulhar numa lagoa só sua é uma das experiências mais surreais do Brasil.",
  tags:["Lagoas entre dunas","Pôr do sol na areia","Banho de água doce"]},
 {id:"jalapao",nome:"Jalapão",local:"Tocantins · Brasil",cats:["brasil","aguas"],img:"/assets/img-5825d916a29c.webp",
  alt:"Fervedouro de águas azul-turquesa cercado pela mata no Jalapão",
  desc:"Fervedouros onde a água brota da areia e não deixa você afundar, cachoeiras escondidas e dunas douradas no coração do cerrado. Aventura de verdade, longe de tudo.",
  tags:["Fervedouros","Cachoeiras","Dunas douradas"]},
 {id:"chapada",nome:"Chapada Diamantina",local:"Bahia · Brasil",cats:["brasil","montanha","aguas"],img:"/assets/img-02d518b2d4ef.webp",
  alt:"Cachoeira caindo entre paredões de pedra na Chapada Diamantina",
  desc:"Cânions, grutas de águas azuis e cachoeiras gigantes entre serras de pedra. A Chapada é o paraíso de quem ama trilha com recompensa no final: um mergulho gelado e inesquecível.",
  tags:["Cachoeiras gigantes","Trilhas e cânions","Grutas e poços azuis"]},
 {id:"amazonia",nome:"Amazônia",local:"Amazonas · Brasil",cats:["brasil","aguas"],img:"/assets/img-2837470370d7.webp",
  alt:"Encontro das águas dos rios Negro e Solimões, perto de Manaus",
  desc:"Rios que parecem mar, floresta sem fim e o famoso Encontro das Águas. Viajar pela Amazônia em grupo é entrar em outro ritmo de mundo — o ritmo do rio.",
  tags:["Encontro das Águas","Floresta e rios","Cultura ribeirinha"]},
 {id:"alter",nome:"Alter do Chão",local:"Pará · Brasil",cats:["brasil","praia","aguas"],img:"/assets/img-d152b0814afc.jpg",
  alt:"Praia de areia branca às margens do rio Tapajós em Alter do Chão",
  desc:"Praias de areia branca e água morna às margens do Tapajós, no meio da Amazônia. O Caribe brasileiro fica no rio — e o pôr do sol de lá é difícil de esquecer.",
  tags:["Praia de rio","Águas do Tapajós","Pôr do sol amazônico"]},
 {id:"jeri",nome:"Jericoacoara, Cumbuco e Fortaleza",local:"Ceará · Brasil",cats:["brasil","praia"],img:"/assets/img-c64ba415825d.jpg",
  alt:"Pôr do sol visto da duna de Jericoacoara, com o mar ao fundo",
  desc:"Dunas, lagoas de água doce, vila de pescadores com ruas de areia e um dos pores do sol mais famosos do país. O litoral cearense em sua melhor versão.",
  tags:["Duna do pôr do sol","Lagoas cristalinas","Vila pé na areia"]},
 {id:"bandeira",nome:"Pico da Bandeira · Caparaó",local:"Minas Gerais / Espírito Santo · Brasil",cats:["brasil","montanha"],img:"/assets/img-48f7caa0f1c7.jpg",
  alt:"Amanhecer acima das nuvens no Parque Nacional do Caparaó",
  desc:"Subir de madrugada para ver o sol nascer acima do mar de nuvens, num dos pontos mais altos do Brasil. Montanha de verdade, com a turma junto do início ao cume.",
  tags:["Nascer do sol no cume","Mar de nuvens","Montanhismo"]},
 {id:"canastra",nome:"Serra da Canastra",local:"Minas Gerais · Brasil",cats:["brasil","montanha","aguas"],img:"/assets/img-6dcbfed45ff7.jpg",
  alt:"Cachoeira Casca d'Anta, na Serra da Canastra",
  desc:"Nascente do rio São Francisco, cachoeiras imensas como a Casca d'Anta e campos de altitude a perder de vista. É aqui que rola o famoso Carnamato da DumasTrekk.",
  tags:["Cachoeira Casca d'Anta","Nascente do São Francisco","Carnamato"]},
 {id:"maua",nome:"Visconde de Mauá",local:"Rio de Janeiro · Brasil",cats:["brasil","montanha","aguas"],img:"/assets/img-ef5bee60d9ed.jpg",
  alt:"Cachoeira do Escorrega, em Visconde de Mauá",
  desc:"Vilarejos de montanha, rios de água gelada e cachoeiras para escorregar, mergulhar e relaxar. O refúgio perfeito na Serra da Mantiqueira, pertinho do Rio.",
  tags:["Cachoeiras e poços","Clima de montanha","Vilarejos charmosos"]},
 {id:"nobres",nome:"Nobres",local:"Mato Grosso · Brasil",cats:["brasil","aguas"],img:"/assets/img-57595a7823cd.jpg",
  alt:"Rio de águas cristalinas cercado de mata em Nobres",
  desc:"Rios tão transparentes que a flutuação vira um aquário natural, com cardumes passando ao seu lado. Um dos segredos mais bem guardados do Centro-Oeste.",
  tags:["Flutuação em rio cristalino","Aquário natural","Cerrado preservado"]},
 {id:"tijuca",nome:"Parque Nacional da Tijuca",local:"Rio de Janeiro · Brasil",cats:["brasil","montanha","aguas"],img:"/assets/img-db49e1f93710.jpg",
  alt:"Cachoeira em meio à mata atlântica do Parque Nacional da Tijuca",
  desc:"Uma floresta inteira dentro da cidade: circuito de cachoeiras, trilhas sombreadas e mirantes sobre o Rio. Natureza de verdade sem sair da capital.",
  tags:["Circuito de cachoeiras","Mata atlântica","Trilhas urbanas"]},
 {id:"rio",nome:"Rio de Janeiro de barco",local:"Rio de Janeiro · Brasil",cats:["brasil","praia","aguas"],img:"/assets/img-015e486b811d.jpg",
  alt:"Pão de Açúcar e a Baía de Guanabara, no Rio de Janeiro",
  desc:"Ver a Cidade Maravilhosa do melhor ângulo: da água. Passeio de barco pela baía com o Pão de Açúcar, as ilhas e o skyline carioca desfilando na sua frente.",
  tags:["Passeio de barco","Baía de Guanabara","Cartões-postais do Rio"]},
 {id:"uyuni",nome:"Atacama + Uyuni",local:"Chile e Bolívia · Internacional",cats:["internacional","montanha"],img:"/assets/img-136c8abe4ccf.jpg",
  alt:"O imenso Salar de Uyuni, na Bolívia, sob céu azul",
  desc:"Do deserto mais árido do mundo ao maior salar do planeta: lagoas coloridas, vulcões, céu estrelado e aquele horizonte branco sem fim. A viagem dos sonhos de muita gente.",
  tags:["Salar de Uyuni","Deserto do Atacama","Céu estrelado"]},
 {id:"machu",nome:"Machu Picchu e Cusco",local:"Peru · Internacional",cats:["internacional","montanha"],img:"/assets/img-64690eb10f4e.jpg",
  alt:"As ruínas incas de Machu Picchu entre montanhas verdes, no Peru",
  desc:"A cidade perdida dos incas no alto dos Andes, com Cusco e o Vale Sagrado pelo caminho. História, montanha e uma energia que só quem foi entende.",
  tags:["Ruínas incas","Andes peruanos","Cusco e Vale Sagrado"]},
 {id:"egito",nome:"Egito + Dubai",local:"Egito e Emirados Árabes · Internacional",cats:["internacional"],img:"/assets/img-54e251877b8f.webp",
  alt:"As pirâmides de Gizé ao pôr do sol, no Egito",
  desc:"Das pirâmides milenares de Gizé ao futuro espelhado de Dubai, numa mesma viagem. Dois mundos opostos, uma turma só — e memórias para a vida inteira.",
  tags:["Pirâmides de Gizé","Rio Nilo","Dubai futurista"]},
 {id:"mexico",nome:"México",local:"México · Internacional",cats:["internacional","praia","aguas"],img:"/assets/img-8c4944842c4e.webp",
  alt:"Ruínas maias de Tulum de frente para o mar do Caribe, no México",
  desc:"Ruínas maias de frente para o Caribe, cenotes de água azul escondidos na mata e aquela energia mexicana que contagia qualquer turma.",
  tags:["Ruínas maias","Cenotes","Mar do Caribe"]}
];

var SAIDAS = [
 {nome:"Passeio de barco no Rio de Janeiro",quando:"26 de dezembro",dia:"26",mes:"dez",img:"/assets/img-015e486b811d.jpg",
  alt:"Pão de Açúcar e a Baía de Guanabara, no Rio de Janeiro",badge:"",
  desc:"Para fechar o ano navegando: o Rio visto da água, com a turma reunida e os cartões-postais da cidade desfilando pela baía."},
 {nome:"Atacama + Uyuni",quando:"13 a 22 de janeiro de 2027",dia:"13",mes:"jan",img:"/assets/img-136c8abe4ccf.jpg",
  alt:"Salar de Uyuni, na Bolívia",badge:"Últimas vagas",
  desc:"Dez dias entre o deserto do Atacama e o Salar de Uyuni — a grande expedição internacional do verão. Corre que está acabando!"},
 {nome:"Circuito de Cachoeiras do Parque Nacional da Tijuca",quando:"30 de janeiro",dia:"30",mes:"jan",img:"/assets/img-db49e1f93710.jpg",
  alt:"Cachoeira na mata do Parque Nacional da Tijuca",badge:"",
  desc:"Um dia de trilha e banho de cachoeira na maior floresta urbana do país, sem sair do Rio de Janeiro."},
 {nome:"Carnamato na Serra da Canastra",quando:"5 a 9 de fevereiro de 2027",dia:"05",mes:"fev",img:"/assets/img-6dcbfed45ff7.jpg",
  alt:"Cachoeira Casca d'Anta, na Serra da Canastra",badge:"",
  desc:"O carnaval de quem prefere cachoeira a bloquinho: cinco dias na Serra da Canastra, entre quedas d'água e campos de altitude."}
];

var FAQ = [
 {q:"Como faço para reservar minha vaga?",
  a:"Aqui no site, na seção Próximas saídas (Agenda aberta): clique em \"Reservar e pagar\" na saída desejada, escolha o número de viajantes, preencha seus dados e pague o sinal ou o valor total pelo Mercado Pago. Você recebe um código de reserva e pode enviar os detalhes para o WhatsApp oficial (21) 98189-5041. Se preferir, também pode reservar conversando com a equipe por lá."},
 {q:"Quais formas de pagamento vocês aceitam?",
  a:"Pix e cartão de crédito pelo Mercado Pago, tanto nas reservas quanto na loja. Nenhum dado de cartão é digitado aqui no site: o pagamento acontece no ambiente seguro do Mercado Pago, e a confirmação é feita pela equipe após o pagamento."},
 {q:"Como compro os produtos da loja?",
  a:"Escolha os itens com a logo da DumasTrekk, adicione ao carrinho e finalize o pedido. O pagamento é pelo Mercado Pago (Pix ou cartão); o frete é calculado depois do pedido ou você combina a retirada com a equipe pelo WhatsApp."},
 {q:"Posso viajar sozinho(a)?",
  a:"Pode — e muita gente vai assim! As viagens são em grupo justamente para você conhecer pessoas novas pelo caminho. Você chega sozinho e volta com amigos de trilha."},
 {q:"Preciso ter experiência em trilhas?",
  a:"Depende do roteiro: há desde passeios tranquilos, como o barco no Rio e o circuito de cachoeiras da Tijuca, até montanhas exigentes, como o Pico da Bandeira. Antes de reservar, pergunte no WhatsApp qual é o nível da saída que você quer — a equipe te orienta com sinceridade."},
 {q:"O que devo levar na mochila?",
  a:"Cada destino pede um preparo diferente (roupa de banho para as cachoeiras, casaco reforçado para a montanha e o deserto…). Ao reservar, você recebe as orientações específicas do seu roteiro para não faltar nada."},
 {q:"Vocês fazem viagens internacionais também?",
  a:"Sim! Além de destinos em todo o Brasil, a DumasTrekk leva turmas para lugares como Atacama + Uyuni, Machu Picchu, México e Egito + Dubai. Fique de olho nas próximas saídas e no Instagram @dumastrekk."},
 {q:"Como fico sabendo das novas datas?",
  a:"As novidades saem primeiro no Instagram @dumastrekk — são mais de 12 mil seguidores acompanhando. Você também pode chamar no WhatsApp e pedir para ser avisado quando abrir turma do destino que você quer."}
];

/* ---------------- marquee ---------------- */
var marqueeTrack = document.getElementById("marqueeTrack");
if(marqueeTrack){
  var nomes = DESTINOS.map(function(d){return d.nome;});
  var seq = nomes.map(function(n){return "<span>"+esc(n)+" <i>✦</i></span>";}).join("");
  marqueeTrack.innerHTML = seq + seq;
}

/* ---------------- menu mobile ---------------- */
var menuBtn = document.getElementById("menuBtn"), navLinks = document.getElementById("navLinks");
menuBtn.addEventListener("click", function(){
  var open = navLinks.classList.toggle("open");
  menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
});
navLinks.addEventListener("click", function(e){
  if(e.target.tagName === "A"){ navLinks.classList.remove("open"); menuBtn.setAttribute("aria-expanded","false"); }
});

/* ---------------- contadores ---------------- */
function animateCount(el){
  var target = parseInt(el.getAttribute("data-count"),10), prefix = el.getAttribute("data-prefix")||"";
  var start = null, dur = 1600;
  function fmt(n){ return prefix + n.toLocaleString("pt-BR"); }
  if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){ el.textContent = fmt(target); return; }
  function step(ts){
    if(!start) start = ts;
    var p = Math.min((ts-start)/dur,1), eased = 1-Math.pow(1-p,3);
    el.textContent = fmt(Math.round(target*eased));
    if(p<1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
var heroStats = document.querySelector(".hero-stats");
if(heroStats){
  var counted = false;
  var statObs = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(en.isIntersecting && !counted){
        counted = true;
        document.querySelectorAll("[data-count]").forEach(animateCount);
        statObs.disconnect();
      }
    });
  },{threshold:.3});
  statObs.observe(heroStats);
}

/* ---------------- reveal ---------------- */
var revObs = new IntersectionObserver(function(entries){
  entries.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add("in"); revObs.unobserve(en.target); } });
},{threshold:.12});
document.querySelectorAll(".reveal").forEach(function(el){ revObs.observe(el); });

/* ---------------- destinos: filtro + busca + modal ---------------- */
var grid = document.getElementById("destGrid"), countEl = document.getElementById("resultCount");
var activeFilter = "todos", query = "";
var CAT_LABEL = {brasil:"Brasil",internacional:"Internacional",montanha:"Montanha",aguas:"Águas e cachoeiras",praia:"Praia"};

function renderDestinos(){
  if(!grid || !countEl) return;
  var list = DESTINOS.filter(function(d){
    var okFilter = activeFilter==="todos" || d.cats.indexOf(activeFilter)>-1;
    var okQuery = !query || norm(d.nome+" "+d.local).indexOf(norm(query))>-1;
    return okFilter && okQuery;
  });
  countEl.textContent = list.length===1 ? "1 destino encontrado" : list.length+" destinos encontrados";
  if(!list.length){
    grid.innerHTML = '<div class="empty"><b>Nenhum destino por aqui… ainda!</b>Tente outra busca ou fale com a gente no WhatsApp — quem sabe a próxima turma não é para lá?</div>';
    return;
  }
  grid.innerHTML = list.map(function(d){
    var tag = d.cats.indexOf("internacional")>-1 ? "Internacional" : "Brasil";
    return '<button class="card" data-id="'+d.id+'" aria-label="Ver detalhes de '+esc(d.nome)+'">'
      + '<span class="thumb"><img src="'+d.img+'" alt="'+esc(d.alt)+'" loading="lazy"><span class="tag">'+tag+'</span></span>'
      + '<span class="card-body"><h3>'+esc(d.nome)+'</h3><p class="place">'+esc(d.local)+'</p>'
      + '<p>'+esc(d.desc.split(". ")[0].replace(/\.$/,""))+'.</p><span class="more">Ver detalhes →</span></span></button>';
  }).join("");
}
if(grid){
  renderDestinos();
  document.querySelectorAll(".filters .chip").forEach(function(chip){
    chip.addEventListener("click", function(){
      document.querySelectorAll(".filters .chip").forEach(function(c){ c.setAttribute("aria-pressed","false"); });
      chip.setAttribute("aria-pressed","true");
      activeFilter = chip.getAttribute("data-filter");
      renderDestinos();
    });
  });
  var searchInput = document.getElementById("searchInput");
  if(searchInput) searchInput.addEventListener("input", function(e){
    query = e.target.value.trim(); renderDestinos();
  });
}

var overlay = document.getElementById("destOverlay"), lastFocus = null, modalDest = null;
function openModal(d){
  if(!overlay) return;
  modalDest = d; lastFocus = document.activeElement;
  document.getElementById("modalImg").src = d.img;
  document.getElementById("modalImg").alt = d.alt;
  document.getElementById("modalTitle").textContent = d.nome;
  document.getElementById("modalPlace").textContent = d.local + " · " + d.cats.map(function(c){return CAT_LABEL[c];}).join(" · ");
  document.getElementById("modalDesc").textContent = d.desc;
  document.getElementById("modalHighlights").innerHTML = d.tags.map(function(t){return "<li>"+esc(t)+"</li>";}).join("");
  document.getElementById("modalWhats").href = waLink("Olá, DumasTrekk! Quero saber mais sobre a viagem para "+d.nome+" ("+d.local+"). Quando é a próxima turma?");
  overlay.classList.add("open");
  document.body.style.overflow = "hidden";
  document.getElementById("modalClose").focus();
}
function closeModal(){
  if(!overlay) return;
  overlay.classList.remove("open");
  document.body.style.overflow = "";
  if(lastFocus) lastFocus.focus();
}
if(grid && overlay){
  grid.addEventListener("click", function(e){
    var card = e.target.closest(".card"); if(!card) return;
    var d = DESTINOS.filter(function(x){return x.id===card.getAttribute("data-id");})[0];
    if(d) openModal(d);
  });
  document.getElementById("modalClose").addEventListener("click", closeModal);
  overlay.addEventListener("click", function(e){ if(e.target===overlay) closeModal(); });
  document.getElementById("modalForm").addEventListener("click", function(){
    if(modalDest && document.getElementById("f-dest")) document.getElementById("f-dest").value = modalDest.nome;
    closeModal(); updatePreview();
    var inter = document.getElementById("interesse");
    if(inter) inter.scrollIntoView({behavior:"smooth",block:"center"});
  });
}

/* ---------------- próximas saídas ---------------- */
var staticTripsGrid = document.getElementById("tripsGrid");
if(staticTripsGrid){
  staticTripsGrid.innerHTML = SAIDAS.map(function(s){
    var msg = "Olá, DumasTrekk! Quero reservar minha vaga no roteiro \""+s.nome+"\" ("+s.quando+"). Pode me passar os detalhes?";
    return '<article class="trip reveal in"><div class="thumb"><img src="'+s.img+'" alt="'+esc(s.alt)+'" loading="lazy">'
      + '<div class="date-badge"><b>'+s.dia+'</b><span>'+s.mes+'</span></div></div>'
      + '<div class="trip-body"><h3>'+esc(s.nome)+'</h3><p class="when">📅 '+esc(s.quando)+'</p><p>'+esc(s.desc)+'</p>'
      + '<div class="trip-foot"><a class="btn btn-wa" style="padding:12px 22px" target="_blank" rel="noopener" href="'+waLink(msg)+'">Reservar pelo WhatsApp</a>'
      + (s.badge ? '<span class="badge-warn">🔥 '+esc(s.badge)+'</span>' : '')
      + '</div></div></article>';
  }).join("");
}

/* contagem regressiva — próxima saída: 26/12/2026 */
var targetDate = new Date("2026-12-26T08:00:00-03:00").getTime();
function tickClock(){
  var dEl = document.getElementById("cd-d");
  if(!dEl) return;
  var diff = targetDate - Date.now();
  if(diff < 0) diff = 0;
  var d = Math.floor(diff/864e5), h = Math.floor(diff/36e5)%24, m = Math.floor(diff/6e4)%60, s = Math.floor(diff/1e3)%60;
  dEl.textContent = d;
  document.getElementById("cd-h").textContent = String(h).padStart(2,"0");
  document.getElementById("cd-m").textContent = String(m).padStart(2,"0");
  document.getElementById("cd-s").textContent = String(s).padStart(2,"0");
}
if(document.getElementById("cd-d")){ tickClock(); setInterval(tickClock, 1000); }

/* ---------------- quiz ---------------- */
var QUIZ = [
 {q:"Para começar: o que faz seu coração bater mais forte?",
  opts:[
   {t:"Ver o sol nascer do alto de uma montanha",s:"Ar puro, altitude e mar de nuvens",v:"montanha"},
   {t:"Mergulhar numa água cristalina",s:"Cachoeira, rio ou lagoa — tanto faz",v:"aguas"},
   {t:"Pé na areia e pôr do sol no mar",s:"Praia boa é praia sem pressa",v:"praia"},
   {t:"Conhecer um lugar que só vi em foto",s:"Quanto mais longe, melhor",v:"internacional"}]},
 {q:"Qual é o seu ritmo ideal de viagem?",
  opts:[
   {t:"Desafio físico, recompensa gigante",s:"Trilha puxada? Tô dentro",v:"montanha"},
   {t:"Aventura com banho no final",s:"Esforço na medida, mergulho garantido",v:"aguas"},
   {t:"Relax total, sem relógio",s:"Rede, sombra e água fresca",v:"praia"},
   {t:"Imersão em outra cultura",s:"História, sabores e paisagens novas",v:"internacional"}]},
 {q:"Escolha uma paisagem para acordar amanhã:",
  opts:[
   {t:"Picos e vales até onde a vista alcança",s:"",v:"montanha"},
   {t:"Um rio transparente cercado de mata",s:"",v:"aguas"},
   {t:"Dunas brancas encontrando o mar",s:"",v:"praia"},
   {t:"Um deserto de sal ou ruínas milenares",s:"",v:"internacional"}]},
 {q:"E o seu passaporte, como está?",
  opts:[
   {t:"Quero desbravar o Brasil primeiro",s:"Nosso país é gigante",v:"brasil"},
   {t:"Pronto para carimbar de novo",s:"O mundo me espera",v:"internacional"},
   {t:"Tanto faz — me leva para a natureza",s:"Perto ou longe, quero verde",v:"aguas"},
   {t:"Só quero sair da rotina",s:"Qualquer trilha já resolve",v:"montanha"}]}
];
var RESULT = {
 montanha:{dest:"bandeira",titulo:"Você é do time Montanha!",
  texto:"Seu lugar é no alto: Pico da Bandeira, Serra da Canastra e Chapada Diamantina foram feitos para você. Prepare as pernas — a vista lá de cima paga cada passo."},
 aguas:{dest:"jalapao",titulo:"Você é do time Águas Cristalinas!",
  texto:"Fervedouros do Jalapão, rios transparentes de Nobres e as cachoeiras da Chapada: se tem água azul no caminho, é para lá que você vai."},
 praia:{dest:"lencois",titulo:"Você é do time Pé na Areia!",
  texto:"Lençóis Maranhenses, Jericoacoara e Alter do Chão combinam com seu ritmo: areia branca, água morna e pôr do sol de cinema."},
 internacional:{dest:"uyuni",titulo:"Você é do time Mundo Afora!",
  texto:"Atacama + Uyuni, Machu Picchu, Egito + Dubai… seu próximo carimbo já tem destino. A DumasTrekk te leva com a turma toda."},
 brasil:{dest:"chapada",titulo:"Você é do time Brasil Profundo!",
  texto:"Do Jalapão à Amazônia, da Canastra aos Lençóis: você quer conhecer o Brasil que pouca gente conhece — e é exatamente isso que a DumasTrekk faz há mais de 9 anos."}
};
var quizBox = document.getElementById("quizBox"), quizStep = 0, quizScore = {};
function renderQuiz(){
  if(!quizBox) return;
  if(quizStep >= QUIZ.length){ renderResult(); return; }
  var item = QUIZ[quizStep];
  quizBox.innerHTML =
    '<div class="quiz-progress"><i style="width:'+(quizStep/QUIZ.length*100)+'%"></i></div>'
    + '<p class="quiz-step">Pergunta '+(quizStep+1)+' de '+QUIZ.length+'</p>'
    + '<h3 class="quiz-q">'+esc(item.q)+'</h3>'
    + '<div class="quiz-opts">' + item.opts.map(function(o,i){
        return '<button class="quiz-opt" data-v="'+o.v+'">'+esc(o.t)+(o.s?'<small>'+esc(o.s)+'</small>':'')+'</button>';
      }).join("") + '</div>';
  quizBox.querySelectorAll(".quiz-opt").forEach(function(btn){
    btn.addEventListener("click", function(){
      var v = btn.getAttribute("data-v");
      quizScore[v] = (quizScore[v]||0)+1;
      quizStep++; renderQuiz();
    });
  });
}
function renderResult(){
  if(!quizBox) return;
  var best = Object.keys(quizScore).sort(function(a,b){return quizScore[b]-quizScore[a];})[0] || "aguas";
  var r = RESULT[best];
  var d = DESTINOS.filter(function(x){return x.id===r.dest;})[0];
  quizBox.innerHTML =
    '<div class="quiz-progress"><i style="width:100%"></i></div>'
    + '<div class="quiz-result"><img src="'+d.img+'" alt="'+esc(d.alt)+'">'
    + '<div><p class="quiz-step">Seu resultado</p><h3>'+esc(r.titulo)+'</h3><p>'+esc(r.texto)+'</p>'
    + '<div class="actions"><a class="btn btn-wa" target="_blank" rel="noopener" href="'
    + waLink("Olá, DumasTrekk! Fiz o quiz no site e meu resultado foi \""+r.titulo+"\" Quero saber das próximas turmas para "+d.nome+"!")
    + '">Quero essa viagem</a>'
    + '<button class="btn btn-ghost" id="quizRestart">Refazer o quiz</button></div></div></div>';
  document.getElementById("quizRestart").addEventListener("click", function(){
    quizStep = 0; quizScore = {}; renderQuiz();
  });
}
renderQuiz();

/* ---------------- galeria + lightbox ---------------- */
var GALERIA = [
 {img:"/assets/img-8337ecf3c7e0.jpg",cap:"Lençóis Maranhenses · MA",cls:"wide",alt:"Lagoas azuis entre dunas brancas nos Lençóis Maranhenses"},
 {img:"/assets/img-6dcbfed45ff7.jpg",cap:"Serra da Canastra · MG",cls:"tall",alt:"Cachoeira Casca d'Anta na Serra da Canastra"},
 {img:"/assets/img-c64ba415825d.jpg",cap:"Jericoacoara · CE",cls:"",alt:"Pôr do sol na duna de Jericoacoara"},
 {img:"/assets/img-64690eb10f4e.jpg",cap:"Machu Picchu · Peru",cls:"",alt:"Ruínas de Machu Picchu entre montanhas"},
 {img:"/assets/img-5825d916a29c.webp",cap:"Jalapão · TO",cls:"",alt:"Fervedouro no Jalapão"},
 {img:"/assets/img-d152b0814afc.jpg",cap:"Alter do Chão · PA",cls:"wide",alt:"Praia de rio em Alter do Chão"},
 {img:"/assets/img-136c8abe4ccf.jpg",cap:"Salar de Uyuni · Bolívia",cls:"",alt:"Salar de Uyuni sob céu azul"},
 {img:"/assets/img-02d518b2d4ef.webp",cap:"Chapada Diamantina · BA",cls:"",alt:"Cachoeira na Chapada Diamantina"}
];
var gallery = document.getElementById("gallery");
var lb = document.getElementById("lbOverlay"), lbIndex = 0;
function showLb(i){
  if(!lb) return;
  lbIndex = (i + GALERIA.length) % GALERIA.length;
  document.getElementById("lbImg").src = GALERIA[lbIndex].img;
  document.getElementById("lbImg").alt = GALERIA[lbIndex].alt;
  document.getElementById("lbCap").textContent = GALERIA[lbIndex].cap + "  ·  " + (lbIndex+1) + "/" + GALERIA.length;
}
function openLb(i){ if(!lb) return; lastFocus = document.activeElement; showLb(i); lb.classList.add("open"); document.body.style.overflow="hidden"; document.getElementById("lbClose").focus(); }
function closeLb(){ if(!lb) return; lb.classList.remove("open"); document.body.style.overflow=""; if(lastFocus) lastFocus.focus(); }
if(gallery){
  gallery.innerHTML = GALERIA.map(function(g,i){
    return '<button class="'+g.cls+'" data-i="'+i+'" aria-label="Ampliar foto: '+esc(g.cap)+'">'
      + '<img src="'+g.img+'" alt="'+esc(g.alt)+'" loading="lazy"><span class="cap">'+esc(g.cap)+'</span></button>';
  }).join("");
  gallery.addEventListener("click", function(e){
    var b = e.target.closest("button"); if(b) openLb(parseInt(b.getAttribute("data-i"),10));
  });
}
if(lb){
  document.getElementById("lbClose").addEventListener("click", closeLb);
  document.getElementById("lbPrev").addEventListener("click", function(){ showLb(lbIndex-1); });
  document.getElementById("lbNext").addEventListener("click", function(){ showLb(lbIndex+1); });
  lb.addEventListener("click", function(e){ if(e.target===lb) closeLb(); });
}
document.addEventListener("keydown", function(e){
  if(e.key === "Escape"){ closeModal(); closeLb(); }
  if(lb && lb.classList.contains("open")){
    if(e.key === "ArrowLeft") showLb(lbIndex-1);
    if(e.key === "ArrowRight") showLb(lbIndex+1);
  }
});

/* ---------------- FAQ ---------------- */
var faqList = document.getElementById("faqList");
if(faqList){
  faqList.innerHTML = FAQ.map(function(f,i){
    return '<div class="faq-item"><button aria-expanded="false" aria-controls="faq-a-'+i+'">'+esc(f.q)
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>'
      + '<div class="faq-a" id="faq-a-'+i+'"><p>'+esc(f.a)+'</p></div></div>';
  }).join("");
  document.querySelectorAll(".faq-item").forEach(function(item){
    var btn = item.querySelector("button"), panel = item.querySelector(".faq-a");
    btn.addEventListener("click", function(){
      var isOpen = item.classList.contains("open");
      document.querySelectorAll(".faq-item.open").forEach(function(o){
        o.classList.remove("open");
        o.querySelector(".faq-a").style.maxHeight = "0";
        o.querySelector("button").setAttribute("aria-expanded","false");
      });
      if(!isOpen){
        item.classList.add("open");
        panel.style.maxHeight = panel.scrollHeight + "px";
        btn.setAttribute("aria-expanded","true");
      }
    });
  });
}

/* ---------------- formulário -> WhatsApp ---------------- */
var destSelect = document.getElementById("f-dest");
var interestForm = document.getElementById("interestForm");
function buildMessage(){
  if(!destSelect) return "";
  var name = document.getElementById("f-name").value.trim();
  var dest = destSelect.value;
  var date = document.getElementById("f-date").value;
  var people = document.getElementById("f-people").value;
  var msg = document.getElementById("f-msg").value.trim();
  var lines = ["Olá, DumasTrekk! " + (name ? "Meu nome é "+name+"." : "Quero viajar com vocês!")];
  lines.push("Tenho interesse em: " + dest + ".");
  if(date){
    var parts = date.split("-");
    lines.push("Data preferida: " + parts[2] + "/" + parts[1] + "/" + parts[0] + ".");
  }
  if(people && parseInt(people,10) > 0) lines.push("Somos " + people + (parseInt(people,10)===1 ? " pessoa." : " pessoas."));
  if(msg) lines.push(msg);
  lines.push("Pode me passar os detalhes e as próximas datas?");
  return lines.join("\n");
}
function updatePreview(){
  var prev = document.getElementById("msgPreview");
  if(prev) prev.innerHTML = "<b>Sua mensagem</b>" + esc(buildMessage());
}
if(destSelect && interestForm){
  var options = ["Ainda não sei — quero uma sugestão"]
    .concat(SAIDAS.map(function(s){ return s.nome+" ("+s.quando+")"; }))
    .concat(DESTINOS.map(function(d){ return d.nome; }));
  destSelect.innerHTML = options.map(function(o){ return '<option value="'+esc(o)+'">'+esc(o)+'</option>'; }).join("");
  ["f-name","f-dest","f-date","f-people","f-msg"].forEach(function(id){
    document.getElementById(id).addEventListener("input", updatePreview);
    document.getElementById(id).addEventListener("change", updatePreview);
  });
  updatePreview();
  interestForm.addEventListener("submit", function(e){
    e.preventDefault();
    var nameInput = document.getElementById("f-name");
    if(!nameInput.value.trim()){
      document.getElementById("formNote").textContent = "Conta pra gente seu nome para a equipe te atender melhor 🙂";
      nameInput.focus();
      return;
    }
    window.open(waLink(buildMessage()), "_blank", "noopener");
  });
}


/* ================================================================
   LOJA + RESERVAS + ADMINISTRAÇÃO
   Dados vindos da API Node.js + PostgreSQL (trips / products / settings).
   DEFAULT_DATA abaixo é só reserva visual se a API estiver fora do ar.
   Pagamento: Checkout Pro do Mercado Pago no servidor (com token),
   link de pagamento cadastrado, ou WhatsApp oficial — nessa ordem.
   Preços de exemplo a confirmar pela empresa antes de divulgar.
   ================================================================ */
var DEFAULT_DATA = {
  version: 1,
  settings: { whatsapp: "5521981895041", email: "dumastrekk@gmail.com", sinalPct: 30, mpLinkGeral: "", valoresExemplo: true },
  trips: [
    { id:"barco-rio", nome:"Passeio de barco no Rio de Janeiro", local:"Baía de Guanabara · RJ", tipo:"passeio",
      inicio:"2026-12-26", fim:"2026-12-26", duracao:"1 dia",
      desc:"Para fechar o ano navegando: o Rio visto da água, com a turma reunida e os cartões-postais da cidade desfilando pela baía.",
      caracteristicas:["Passeio de barco em grupo","Vista do Pão de Açúcar","Parada para banho (conforme condições do mar)"],
      incluso:"Passeio de barco e acompanhamento da equipe DumasTrekk.", naoIncluso:"Alimentação, bebidas e transporte até o ponto de encontro.",
      nivel:"Leve", vagasTotal:40, vagasRestantes:40, encontro:"A confirmar pela equipe no WhatsApp", levar:"Roupa de banho, protetor solar, boné e garrafa de água.",
      preco:180, sinalPct:null, mpLink:"", img:"/assets/img-015e486b811d.jpg", status:"abertas" },
    { id:"atacama-uyuni", nome:"Atacama + Uyuni", local:"Chile e Bolívia", tipo:"viagem",
      inicio:"2027-01-13", fim:"2027-01-22", duracao:"10 dias",
      desc:"Dez dias entre o deserto do Atacama e o Salar de Uyuni — a grande expedição internacional do verão. Corre que está acabando!",
      caracteristicas:["Salar de Uyuni","Deserto do Atacama","Lagoas coloridas e vulcões","Céu estrelado"],
      incluso:"Roteiro em grupo com acompanhamento da equipe (detalhes completos com a DumasTrekk).", naoIncluso:"Passagens aéreas, alimentação não citada no roteiro e despesas pessoais.",
      nivel:"Moderado", vagasTotal:20, vagasRestantes:4, encontro:"A confirmar pela equipe no WhatsApp", levar:"Roupas de frio para altitude, protetor solar, óculos de sol e documentos de viagem.",
      preco:8500, sinalPct:null, mpLink:"", img:"/assets/img-136c8abe4ccf.jpg", status:"ultimas" },
    { id:"tijuca", nome:"Circuito de Cachoeiras do Parque Nacional da Tijuca", local:"Rio de Janeiro · RJ", tipo:"trilha",
      inicio:"2027-01-30", fim:"2027-01-30", duracao:"1 dia",
      desc:"Um dia de trilha e banho de cachoeira na maior floresta urbana do país, sem sair do Rio de Janeiro.",
      caracteristicas:["Circuito de cachoeiras","Trilha na mata atlântica","Banho de cachoeira"],
      incluso:"Trilha guiada em grupo com a equipe DumasTrekk.", naoIncluso:"Alimentação e transporte até o ponto de encontro.",
      nivel:"Leve a moderado", vagasTotal:25, vagasRestantes:25, encontro:"A confirmar pela equipe no WhatsApp", levar:"Tênis ou bota de trilha, roupa de banho, repelente e garrafa de água.",
      preco:150, sinalPct:null, mpLink:"", img:"/assets/img-db49e1f93710.jpg", status:"abertas" },
    { id:"carnamato", nome:"Carnamato na Serra da Canastra", local:"Serra da Canastra · MG", tipo:"viagem",
      inicio:"2027-02-05", fim:"2027-02-09", duracao:"5 dias",
      desc:"O carnaval de quem prefere cachoeira a bloquinho: cinco dias na Serra da Canastra, entre quedas d'água e campos de altitude.",
      caracteristicas:["Cachoeira Casca d'Anta","Nascente do rio São Francisco","Campos de altitude","Carnaval na natureza"],
      incluso:"Roteiro em grupo com acompanhamento da equipe (detalhes completos com a DumasTrekk).", naoIncluso:"Alimentação não citada no roteiro e despesas pessoais.",
      nivel:"Moderado", vagasTotal:20, vagasRestantes:20, encontro:"A confirmar pela equipe no WhatsApp", levar:"Roupa de banho, calçado de trilha, protetor solar e mochila de ataque.",
      preco:1450, sinalPct:null, mpLink:"", img:"/assets/img-6dcbfed45ff7.jpg", status:"abertas" }
  ],
  products: [
    { id:"mochila", nome:"Mochila de trilha DumasTrekk", desc:"Mochila de ataque para trilhas e viagens em grupo, com a logo oficial bordada em patch circular.", preco:249.9, variacoes:["Verde"], mpLink:"", img:"/assets/img-02d6a808d30b.jpg", ativo:true },
    { id:"bone", nome:"Boné trucker DumasTrekk", desc:"Boné trucker preto com patch da logo oficial. Proteção e estilo para qualquer trilha.", preco:79.9, variacoes:["Preto"], mpLink:"", img:"/assets/img-96e0e4bacf8c.jpg", ativo:true },
    { id:"camisa-dry", nome:"Camisa dry-fit manga longa", desc:"Camisa leve de secagem rápida, ideal para trilhas, cachoeiras e dias de sol forte.", preco:119.9, variacoes:["P","M","G","GG"], mpLink:"", img:"/assets/img-1c4a2b84798b.jpg", ativo:true },
    { id:"camiseta", nome:"Camiseta DumasTrekk", desc:"Camiseta verde com a logo oficial no peito — o uniforme não oficial da turma.", preco:89.9, variacoes:["P","M","G","GG"], mpLink:"", img:"/assets/img-9cb6d79fda06.jpg", ativo:true },
    { id:"garrafa", nome:"Garrafa térmica DumasTrekk", desc:"Garrafa térmica em aço inox para manter a água gelada do início ao fim da trilha.", preco:99.9, variacoes:["Preta"], mpLink:"", img:"/assets/img-9a9b9973d434.jpg", ativo:true },
    { id:"caneca", nome:"Caneca esmaltada DumasTrekk", desc:"Caneca esmaltada branca com a logo oficial, pronta para o café do acampamento.", preco:49.9, variacoes:["Branca"], mpLink:"", img:"/assets/img-2e2bdfa37252.jpg", ativo:true },
    { id:"bandana", nome:"Bandana / buff topográfico", desc:"Buff multiuso com estampa topográfica laranja e verde e a logo oficial.", preco:39.9, variacoes:["Laranja/verde"], mpLink:"", img:"/assets/img-9a2796f55aee.jpg", ativo:true },
    { id:"meias", nome:"Meias de trekking DumasTrekk", desc:"Par de meias de trekking acolchoadas, para terminar a trilha com o pé inteiro.", preco:44.9, variacoes:["34–38","39–43"], mpLink:"", img:"/assets/img-e8fbb2a474bd.jpg", ativo:true }
  ]
};

function clone(o){ return JSON.parse(JSON.stringify(o)); }
var DATA = clone(DEFAULT_DATA);
var ADMIN_ORDERS = [], ADMIN_RESERVATIONS = [];
function adminToken(){ try{ return sessionStorage.getItem("dt_admin_token") || ""; }catch(e){ return ""; } }
function setAdminToken(t){ try{ t ? sessionStorage.setItem("dt_admin_token", t) : sessionStorage.removeItem("dt_admin_token"); }catch(e){} }
async function api(path, opts){
  opts = opts || {};
  var headers = { "Content-Type": "application/json" };
  if(opts.admin && adminToken()) headers.Authorization = "Bearer " + adminToken();
  var res = await fetch(path, { method: opts.method || "GET", headers: headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  var data = await res.json().catch(function(){ return {}; });
  if(res.status === 401 && opts.admin){ setAdminToken(""); renderAdmin(); }
  if(!res.ok) throw new Error(data.error || ("Erro " + res.status + " ao falar com o servidor."));
  return data;
}
async function loadPublicData(){
  var data = await api("/api/bootstrap");
  DATA = { trips: data.trips, products: data.products, settings: data.settings };
}
async function loadAdminData(){
  var results = await Promise.all([
    api("/api/admin/trips", {admin:true}), api("/api/admin/products", {admin:true}),
    api("/api/admin/settings", {admin:true}), api("/api/admin/orders", {admin:true}),
    api("/api/admin/reservations", {admin:true})
  ]);
  DATA = { trips: results[0].trips, products: results[1].products, settings: results[2].settings };
  ADMIN_ORDERS = results[3].orders; ADMIN_RESERVATIONS = results[4].reservations;
}

var cart = [];
try{ cart = JSON.parse(localStorage.getItem("dt_cart_v1") || "[]"); if(!Array.isArray(cart)) cart = []; }catch(e){ cart = []; }
function saveCart(){ try{ localStorage.setItem("dt_cart_v1", JSON.stringify(cart)); }catch(e){} }

function money(v){ return (Number(v)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }
function uid(p){ return p + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }
function genCode(){
  var chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", s = "";
  for(var i=0;i<4;i++) s += chars[Math.floor(Math.random()*chars.length)];
  return "DT-" + new Date().getFullYear() + "-" + s;
}
var toastTimer = null;
function toast(msg){
  var t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ t.classList.remove("show"); }, 3200);
}
function waNum(){ return String(DATA.settings.whatsapp || "5521981895041").replace(/\D/g,""); }
function waMsg(msg){ return "https://wa.me/" + waNum() + "?text=" + encodeURIComponent(msg); }
function applySettingsLinks(){
  document.querySelectorAll('a[href*="wa.me/"]').forEach(function(a){
    a.href = a.href.replace(/wa\.me\/\d+/, "wa.me/" + waNum());
  });
  if(DATA.settings.email){
    document.querySelectorAll('a[href^="mailto:"]').forEach(function(a){
      a.href = "mailto:" + DATA.settings.email;
      if(a.textContent.indexOf("@") > -1) a.textContent = DATA.settings.email;
    });
  }
}
function parseNum(v){
  var s = String(v == null ? "" : v).trim();
  if(s.indexOf(",") > -1) s = s.replace(/\./g,"").replace(",",".");
  var n = parseFloat(s);
  return isFinite(n) ? n : 0;
}
function fmtDate(iso){
  if(!iso) return "";
  var p = iso.split("-"); if(p.length !== 3) return iso;
  return p[2] + "/" + p[1] + "/" + p[0];
}
var MESES = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
function fmtRange(t){
  if(t.inicio && t.fim && t.inicio !== t.fim) return fmtDate(t.inicio) + " a " + fmtDate(t.fim);
  return fmtDate(t.inicio);
}
var STATUS_LABEL = { rascunho:"Rascunho", abertas:"Vagas abertas", ultimas:"Últimas vagas", esgotado:"Esgotado" };
function tripSoldOut(t){ return t.status === "esgotado" || Number(t.vagasRestantes) <= 0; }
function publishedTrips(){
  return DATA.trips.filter(function(t){ return t.status !== "rascunho"; })
    .slice().sort(function(a,b){ return String(a.inicio||"").localeCompare(String(b.inicio||"")); });
}
function findTrip(id){ return DATA.trips.filter(function(t){ return t.id === id; })[0]; }
function findProduct(id){ return DATA.products.filter(function(p){ return p.id === id; })[0]; }
function exLabel(){ return DATA.settings.valoresExemplo === false ? "" : " (exemplo, a confirmar)"; }
function tripSinalPct(t){
  if(t.sinalPct !== null && t.sinalPct !== undefined && t.sinalPct !== "") return Number(t.sinalPct);
  var d = DATA.settings.sinalPct;
  return (d == null || d === "") ? 30 : Number(d);
}


/* ---------------- próximas saídas (a partir do admin) ---------------- */
function renderTrips(){
  var gridEl = document.getElementById("tripsGrid");
  if(!gridEl) return;
  var list = publishedTrips();
  if(!list.length){
    gridEl.innerHTML = '<div class="empty"><b>Nenhuma saída aberta no momento</b>Chame a gente no WhatsApp para saber das próximas turmas.</div>';
    return;
  }
  gridEl.innerHTML = list.map(function(t){
    var sold = tripSoldOut(t);
    var dia = t.inicio ? t.inicio.split("-")[2] : "–";
    var mes = t.inicio ? MESES[parseInt(t.inicio.split("-")[1],10)-1] : "";
    var badge = sold ? '<span class="badge-warn">Esgotado</span>'
      : (t.status === "ultimas" ? '<span class="badge-warn">🔥 Últimas vagas</span>' : "");
    var feats = (t.caracteristicas||[]).length
      ? '<ul class="highlights" style="margin:0 0 12px">' + t.caracteristicas.map(function(c){ return "<li>"+esc(c)+"</li>"; }).join("") + "</ul>" : "";
    var details = '<details class="trip-details"><summary>Detalhes do roteiro</summary>'
      + (t.local ? "<p><b>Local:</b> "+esc(t.local)+"</p>" : "")
      + (t.duracao ? "<p><b>Duração:</b> "+esc(t.duracao)+"</p>" : "")
      + (t.nivel ? "<p><b>Nível:</b> "+esc(t.nivel)+"</p>" : "")
      + (t.encontro ? "<p><b>Ponto de encontro:</b> "+esc(t.encontro)+"</p>" : "")
      + (t.incluso ? "<p><b>Incluso:</b> "+esc(t.incluso)+"</p>" : "")
      + (t.naoIncluso ? "<p><b>Não incluso:</b> "+esc(t.naoIncluso)+"</p>" : "")
      + (t.levar ? "<p><b>O que levar:</b> "+esc(t.levar)+"</p>" : "")
      + "</details>";
    return '<article class="trip reveal in"><div class="thumb"><img src="'+esc(t.img||"/assets/img-453b1f60d268.jpg")+'" alt="'+esc(t.nome)+'" loading="lazy">'
      + '<div class="date-badge"><b>'+esc(dia)+'</b><span>'+esc(mes)+'</span></div></div>'
      + '<div class="trip-body"><h3>'+esc(t.nome)+'</h3>'
      + '<p class="when">📅 '+esc(fmtRange(t))+(t.duracao ? " · "+esc(t.duracao) : "")+'</p>'
      + '<p>'+esc(t.desc||"")+'</p>' + feats + details
      + '<p class="trip-price">'+money(t.preco)+' <small>por pessoa'+exLabel()+' · sinal de '+tripSinalPct(t)+'% para reservar</small></p>'
      + '<div class="trip-foot">'
      + (sold
          ? '<button class="btn btn-outline" disabled>Esgotado</button>'
          : '<button class="btn btn-accent" data-book="'+esc(t.id)+'">Reservar e pagar</button>')
      + '<a class="btn btn-outline" target="_blank" rel="noopener" href="'
      + waMsg('Olá, DumasTrekk! Quero saber mais sobre "'+t.nome+'" ('+fmtRange(t)+'). Pode me passar os detalhes?')
      + '">Perguntar no WhatsApp</a>' + badge
      + '</div></div></article>';
  }).join("");
}
if(staticTripsGrid){
  staticTripsGrid.addEventListener("click", function(e){
    var b = e.target.closest("[data-book]"); if(!b) return;
    selectTrip(b.getAttribute("data-book"));
    goBookingStep(1);
    openBookingModal();
  });
}

/* ---------------- loja ---------------- */
function renderProducts(){
  var el = document.getElementById("productsGrid");
  if(!el) return;
  var list = DATA.products.filter(function(p){ return p.ativo !== false; });
  if(!list.length){
    el.innerHTML = '<div class="empty"><b>A loja está sendo preparada</b>Novidades em breve no Instagram @dumastrekk.</div>';
    return;
  }
  el.innerHTML = list.map(function(p){
    var vars = (p.variacoes||[]).filter(Boolean);
    var varHtml = vars.length
      ? '<div><label for="var-'+esc(p.id)+'">Variação</label><select id="var-'+esc(p.id)+'" data-variant="'+esc(p.id)+'">'
        + vars.map(function(v){ return '<option value="'+esc(v)+'">'+esc(v)+'</option>'; }).join("") + "</select></div>"
      : "<div></div>";
    return '<article class="product"><div class="thumb"><img src="'+esc(p.img||"/assets/img-453b1f60d268.jpg")+'" alt="'+esc(p.nome)+' com a logo oficial da DumasTrekk" loading="lazy">'
      + '<span class="logo-badge">Logo oficial</span></div>'
      + '<div class="product-body"><h3>'+esc(p.nome)+'</h3><p>'+esc(p.desc||"")+'</p>'
      + '<div class="price">'+money(p.preco)+'<small>Pix ou cartão pelo Mercado Pago</small></div>'
      + '<div class="var-row">' + varHtml
      + '<div><label>Qtd.</label><span class="qty"><button type="button" data-qminus="'+esc(p.id)+'" aria-label="Diminuir quantidade">−</button>'
      + '<output id="qty-'+esc(p.id)+'">1</output>'
      + '<button type="button" data-qplus="'+esc(p.id)+'" aria-label="Aumentar quantidade">+</button></span></div></div>'
      + '<button class="btn btn-brand add-btn" data-add="'+esc(p.id)+'">Adicionar ao carrinho</button>'
      + "</div></article>";
  }).join("");
}
var productsGridEl = document.getElementById("productsGrid");
if(productsGridEl){
  productsGridEl.addEventListener("click", function(e){
    var plus = e.target.closest("[data-qplus]"), minus = e.target.closest("[data-qminus]"), add = e.target.closest("[data-add]");
    if(plus || minus){
      var id = (plus||minus).getAttribute(plus ? "data-qplus" : "data-qminus");
      var out = document.getElementById("qty-"+id);
      var q = parseInt(out.textContent,10) + (plus ? 1 : -1);
      out.textContent = Math.min(20, Math.max(1, q));
      return;
    }
    if(add){
      var pid = add.getAttribute("data-add");
      var sel = document.querySelector('[data-variant="'+pid+'"]');
      var qty = parseInt(document.getElementById("qty-"+pid).textContent,10) || 1;
      addToCart(pid, sel ? sel.value : "", qty);
    }
  });
}

/* ---------------- carrinho ---------------- */
var cartBuyer = { nome:"", whats:"", entrega:"retirada" };
function cartItemsDetailed(){
  return cart.map(function(item){
    var p = findProduct(item.productId);
    return p ? { product:p, variant:item.variant||"", qty:item.qty } : null;
  }).filter(Boolean);
}
function cartSubtotal(){
  return cartItemsDetailed().reduce(function(s,i){ return s + Number(i.product.preco||0) * i.qty; }, 0);
}
function updateCartCount(){
  var n = cart.reduce(function(s,i){ return s + i.qty; }, 0);
  document.getElementById("cartCount").textContent = n;
}
function addToCart(pid, variant, qty){
  var found = cart.filter(function(i){ return i.productId === pid && (i.variant||"") === variant; })[0];
  if(found) found.qty = Math.min(50, found.qty + qty);
  else cart.push({ productId:pid, variant:variant, qty:qty });
  saveCart(); updateCartCount(); renderCart();
  var p = findProduct(pid);
  toast((p ? p.nome : "Produto") + " adicionado ao carrinho ✓");
  openCart();
}
function renderCart(){
  cart = cart.filter(function(i){ return !!findProduct(i.productId); });
  var items = cartItemsDetailed();
  var body = document.getElementById("cartBody"), foot = document.getElementById("cartFoot");
  updateCartCount();
  if(!items.length){
    body.innerHTML = '<div class="cart-empty"><b>Seu carrinho está vazio</b>Que tal uma mochila nova para a próxima trilha?</div>';
    foot.innerHTML = '<button class="btn btn-brand" style="width:100%" id="cartGoShop">Ver produtos da loja</button>';
    document.getElementById("cartGoShop").addEventListener("click", function(){
      closeCart();
      var lojaEl = document.getElementById("loja");
      if(lojaEl) lojaEl.scrollIntoView({behavior:"smooth"});
      else window.location.href = "/loja.html";
    });
    return;
  }
  body.innerHTML = items.map(function(i, idx){
    return '<div class="cart-item"><img src="'+esc(i.product.img||"/assets/img-453b1f60d268.jpg")+'" alt="">'
      + '<div><h4>'+esc(i.product.nome)+'</h4>'
      + (i.variant ? '<p class="variant">Variação: '+esc(i.variant)+'</p>' : '<p class="variant">'+money(i.product.preco)+' cada</p>')
      + '<div class="line"><span class="qty"><button type="button" data-cart-minus="'+idx+'" aria-label="Diminuir">−</button>'
      + '<output>'+i.qty+'</output><button type="button" data-cart-plus="'+idx+'" aria-label="Aumentar">+</button></span>'
      + '<b>'+money(Number(i.product.preco||0)*i.qty)+'</b></div>'
      + '<button class="remove-btn" data-cart-remove="'+idx+'">Remover</button>'
      + "</div></div>";
  }).join("")
  + '<div style="margin-top:20px"><h4 style="margin:0 0 12px">Seus dados para o pedido</h4>'
  + '<div class="field"><label for="c-name">Nome</label><input id="c-name" type="text" autocomplete="name" placeholder="Seu nome" value="'+esc(cartBuyer.nome)+'"></div>'
  + '<div class="field"><label for="c-whats">WhatsApp (com DDD)</label><input id="c-whats" type="tel" autocomplete="tel" inputmode="tel" placeholder="(21) 99999-9999" value="'+esc(cartBuyer.whats)+'"></div>'
  + '<div class="radio-cards" role="radiogroup" aria-label="Entrega">'
  + '<label class="radio-card"><input type="radio" name="entrega" value="retirada"'+(cartBuyer.entrega==="retirada"?" checked":"")+'><span><b>Retirada a combinar</b><span>Combine o local com a equipe pelo WhatsApp.</span></span></label>'
  + '<label class="radio-card"><input type="radio" name="entrega" value="frete"'+(cartBuyer.entrega==="frete"?" checked":"")+'><span><b>Envio — frete a calcular</b><span>A equipe calcula e informa o valor do frete depois do pedido.</span></span></label>'
  + "</div></div>";
  var sub = cartSubtotal();
  foot.innerHTML = '<div class="totals"><div><span>Subtotal</span><b>'+money(sub)+'</b></div>'
    + '<div class="muted"><span>Frete</span><span>'+(cartBuyer.entrega==="frete" ? "a calcular" : "retirada a combinar")+'</span></div>'
    + '<div class="grand"><span>Total</span><span>'+money(sub)+(cartBuyer.entrega==="frete" ? " + frete" : "")+'</span></div></div>'
    + '<button class="btn btn-accent" style="width:100%" id="cartCheckout">Finalizar compra</button>'
    + '<p class="form-note">Pagamento com Pix ou cartão pelo Mercado Pago.</p>';
  document.getElementById("cartCheckout").addEventListener("click", checkoutCart);
}
document.getElementById("cartBody").addEventListener("click", function(e){
  var plus = e.target.closest("[data-cart-plus]"), minus = e.target.closest("[data-cart-minus]"), rem = e.target.closest("[data-cart-remove]");
  if(plus){ cart[+plus.getAttribute("data-cart-plus")].qty = Math.min(50, cart[+plus.getAttribute("data-cart-plus")].qty + 1); }
  else if(minus){ var i = +minus.getAttribute("data-cart-minus"); cart[i].qty--; if(cart[i].qty <= 0) cart.splice(i,1); }
  else if(rem){ cart.splice(+rem.getAttribute("data-cart-remove"),1); }
  else return;
  saveCart(); renderCart();
});
document.getElementById("cartBody").addEventListener("input", function(e){
  if(e.target.id === "c-name") cartBuyer.nome = e.target.value;
  if(e.target.id === "c-whats") cartBuyer.whats = e.target.value;
  if(e.target.name === "entrega"){ cartBuyer.entrega = e.target.value; renderCart(); }
});
var cartOverlay = document.getElementById("cartOverlay");
function openCart(){ renderCart(); cartOverlay.classList.add("open"); document.body.style.overflow = "hidden"; document.getElementById("cartClose").focus(); }
function closeCart(){ cartOverlay.classList.remove("open"); document.body.style.overflow = ""; }
document.getElementById("cartOpen").addEventListener("click", openCart);
document.getElementById("cartClose").addEventListener("click", closeCart);
cartOverlay.addEventListener("click", function(e){ if(e.target === cartOverlay) closeCart(); });

/* checkout da loja: cria o pedido no servidor (Postgres) e paga pelo
   Mercado Pago (Checkout Pro ou link) ou cai no WhatsApp oficial */
async function checkoutCart(){
  var nomeEl = document.getElementById("c-name"), whatsEl = document.getElementById("c-whats");
  cartBuyer.nome = nomeEl ? nomeEl.value.trim() : cartBuyer.nome;
  cartBuyer.whats = whatsEl ? whatsEl.value.trim() : cartBuyer.whats;
  if(!cartBuyer.nome){ toast("Conta pra gente seu nome para fechar o pedido 🙂"); if(nomeEl) nomeEl.focus(); return; }
  if(cartBuyer.whats.replace(/\D/g,"").length < 10){ toast("Informe um WhatsApp válido com DDD."); if(whatsEl) whatsEl.focus(); return; }
  var items = cartItemsDetailed(), sub = cartSubtotal();
  var btn = document.getElementById("cartCheckout");
  if(btn){ btn.disabled = true; btn.textContent = "Criando pedido…"; }
  var result;
  try{
    result = await api("/api/orders", { method:"POST", body:{
      nome: cartBuyer.nome, whatsapp: cartBuyer.whats, entrega: cartBuyer.entrega,
      items: items.map(function(i){ return { productId: i.product.id, variant: i.variant, qty: i.qty }; })
    }});
  }catch(err){
    toast(err.message);
    if(btn){ btn.disabled = false; btn.textContent = "Finalizar compra"; }
    return;
  }
  var code = result.code, payment = result.payment || {};
  var checkoutHref = safeUrl(payment.checkout_url);
  var waHref = safeUrl(result.whatsapp_url || payment.whatsapp_url) || "#";
  var entregaTxt = cartBuyer.entrega === "frete" ? "Envio (frete a calcular)" : "Retirada a combinar";
  var payHtml = checkoutHref
    ? '<p><b>Status: aguardando confirmação do pagamento.</b> Pague com Pix ou cartão no Mercado Pago. A confirmação é automática quando o pagamento é aprovado.</p>'
      + '<div class="pay-methods"><span>Pix</span><span>Cartão de crédito</span><span>Mercado Pago</span></div>'
      + '<a class="btn btn-brand" style="width:100%;margin-bottom:10px" target="_blank" rel="noopener" href="'+esc(checkoutHref)+'">Pagar '+money(result.total)+' no Mercado Pago ↗</a>'
    : '<p><b>Status: aguardando link de pagamento.</b> Para concluir, envie o pedido pelo WhatsApp: a equipe responde com o link de pagamento do Mercado Pago (Pix ou cartão) e confirma seu pedido.</p>'
      + '<div class="pay-methods"><span>Pix</span><span>Cartão de crédito</span><span>Mercado Pago</span></div>';
  document.getElementById("checkoutBody").innerHTML =
    '<h3 id="checkoutTitle">Pedido criado! 🎒</h3>'
    + '<div class="status-box"><span style="color:var(--muted);font-weight:700">Código do pedido</span><div class="code">'+esc(code)+'</div>'
    + payHtml + "</div>"
    + '<div class="summary"><dl>'
    + items.map(function(i){ return "<div><dt>"+i.qty+"x "+esc(i.product.nome)+(i.variant?" ("+esc(i.variant)+")":"")+"</dt><dd>"+money(Number(i.product.preco||0)*i.qty)+"</dd></div>"; }).join("")
    + "<div><dt>Entrega</dt><dd>"+entregaTxt+"</dd></div>"
    + '<div class="due"><dt>Total</dt><dd>'+money(result.total)+(cartBuyer.entrega==="frete"?" + frete":"")+"</dd></div>"
    + "</dl></div>"
    + '<a class="btn btn-wa" style="width:100%" target="_blank" rel="noopener" href="'+esc(waHref)+'">Enviar pedido e comprovante no WhatsApp</a>'
    + '<p class="form-note">Guarde o código '+esc(code)+'. A confirmação do pedido é feita após o pagamento no Mercado Pago.</p>';
  cart = []; saveCart(); updateCartCount(); closeCart();
  var ov = document.getElementById("checkoutOverlay");
  ov.classList.add("open"); document.body.style.overflow = "hidden";
  document.getElementById("checkoutClose").focus();
}
document.getElementById("checkoutClose").addEventListener("click", function(){
  document.getElementById("checkoutOverlay").classList.remove("open");
  document.body.style.overflow = "";
});
document.getElementById("checkoutOverlay").addEventListener("click", function(e){
  if(e.target === this){ this.classList.remove("open"); document.body.style.overflow = ""; }
});


/* ---------------- reservas em etapas ---------------- */
var bookingOverlay = document.getElementById("bookingOverlay");
var booking = { tripId:null, travelers:1, payType:"sinal", code:null };
function openBookingModal(){
  if(!bookingOverlay) return;
  bookingOverlay.classList.add("open");
  document.body.style.overflow = "hidden";
}
function closeBookingModal(){
  if(!bookingOverlay) return;
  bookingOverlay.classList.remove("open");
  document.body.style.overflow = "";
}
if(bookingOverlay){
  document.getElementById("bookingClose").addEventListener("click", closeBookingModal);
  bookingOverlay.addEventListener("click", function(e){ if(e.target === bookingOverlay) closeBookingModal(); });
}
function bookingTrip(){ return findTrip(booking.tripId) || publishedTrips().filter(function(t){ return !tripSoldOut(t); })[0] || publishedTrips()[0]; }
function bookingCalc(){
  var t = bookingTrip(); if(!t) return { total:0, due:0, rest:0, pct:30 };
  var total = Number(t.preco||0) * booking.travelers;
  var pct = tripSinalPct(t);
  var due = booking.payType === "total" ? total : Math.round(total * pct) / 100;
  return { total:total, due:due, rest:total - due, pct:pct };
}
function selectTrip(id){
  booking.tripId = id; booking.code = null;
  var t = findTrip(id);
  if(t) booking.travelers = Math.max(1, Math.min(booking.travelers, Math.max(1, Number(t.vagasRestantes)||1)));
  renderBooking();
}
function goBookingStep(n){
  if(!document.getElementById("bookingBox")) return;
  [1,2,3].forEach(function(i){
    document.getElementById("bookingStep"+i).hidden = i !== n;
  });
  document.querySelectorAll("#bookingSteps span").forEach(function(s){
    var i = +s.getAttribute("data-step");
    s.classList.toggle("active", i === n);
    s.classList.toggle("done", i < n);
  });
}
function renderBooking(){
  if(!document.getElementById("bookingBox")) return;
  var list = publishedTrips();
  var current = bookingTrip();
  if(current) booking.tripId = current.id;
  document.getElementById("tripChoices").innerHTML = list.length ? list.map(function(t){
    var sold = tripSoldOut(t);
    return '<button type="button" class="trip-choice" data-choice="'+esc(t.id)+'" aria-pressed="'+(current && t.id===current.id ? "true":"false")+'"'+(sold?" disabled":"")+'>'
      + '<img src="'+esc(t.img||"/assets/img-453b1f60d268.jpg")+'" alt="">'
      + '<span><b>'+esc(t.nome)+'</b><span>📅 '+esc(fmtRange(t))+(t.local ? " · "+esc(t.local) : "")+'</span>'
      + '<span class="choice-price">'+money(t.preco)+' por pessoa'+exLabel()+'</span>'
      + '<span>'+(sold ? "Esgotado" : (t.status==="ultimas" ? "🔥 Últimas vagas · " : "") + (Number(t.vagasRestantes)||0) + " vaga(s) restante(s)" + exLabel())+'</span></span></button>';
  }).join("") : '<p style="color:var(--muted)">Nenhuma saída aberta no momento. Chame a gente no WhatsApp!</p>';
  document.getElementById("travelersOut").textContent = booking.travelers;
  var hint = document.getElementById("seatsHint");
  if(current) hint.textContent = tripSoldOut(current) ? "Esta saída está esgotada." : "Vagas restantes nesta turma: " + (Number(current.vagasRestantes)||0) + exLabel() + ".";
  var c = bookingCalc();
  document.getElementById("step1Summary").innerHTML = current
    ? "<dl><div><dt>Roteiro</dt><dd>"+esc(current.nome)+"</dd></div>"
      + "<div><dt>Data</dt><dd>"+esc(fmtRange(current))+"</dd></div>"
      + "<div><dt>"+money(current.preco)+" × "+booking.travelers+" viajante(s)</dt><dd>"+money(c.total)+"</dd></div>"
      + '<div class="due"><dt>Sinal para reservar ('+c.pct+'%)</dt><dd>'+money(Math.round(c.total*c.pct)/100)+"</dd></div></dl>"
    : "<p>Escolha um roteiro para continuar.</p>";
  document.getElementById("payOptions").innerHTML =
    '<label class="radio-card"><input type="radio" name="payType" value="sinal"'+(booking.payType==="sinal"?" checked":"")+'><span><b>Pagar o sinal agora — '+money(Math.round(c.total*c.pct)/100)+'</b><span>'+c.pct+'% do total para garantir as vagas. Restante de '+money(c.total - Math.round(c.total*c.pct)/100)+' a combinar com a equipe.</span></span></label>'
    + '<label class="radio-card"><input type="radio" name="payType" value="total"'+(booking.payType==="total"?" checked":"")+'><span><b>Pagar o valor total agora — '+money(c.total)+'</b><span>Tudo resolvido de uma vez, sem saldo restante.</span></span></label>';
}
if(document.getElementById("bookingBox")){
  document.getElementById("tripChoices").addEventListener("click", function(e){
    var b = e.target.closest("[data-choice]"); if(b && !b.disabled) selectTrip(b.getAttribute("data-choice"));
  });
  document.getElementById("travelersPlus").addEventListener("click", function(){
    var t = bookingTrip(); var max = t ? Math.max(1, Number(t.vagasRestantes)||1) : 20;
    booking.travelers = Math.min(max, booking.travelers + 1); booking.code = null; renderBooking();
  });
  document.getElementById("travelersMinus").addEventListener("click", function(){
    booking.travelers = Math.max(1, booking.travelers - 1); booking.code = null; renderBooking();
  });
  document.getElementById("payOptions").addEventListener("change", function(e){
    if(e.target.name === "payType"){ booking.payType = e.target.value; booking.code = null; }
  });
  document.getElementById("toStep2").addEventListener("click", function(){
    var t = bookingTrip();
    if(!t || tripSoldOut(t)){ toast("Escolha uma saída com vagas abertas."); return; }
    goBookingStep(2);
  });
  document.getElementById("backStep1").addEventListener("click", function(){ goBookingStep(1); });
  document.getElementById("backStep2").addEventListener("click", function(){ goBookingStep(2); });
  document.getElementById("newBooking").addEventListener("click", function(){
    booking.code = null; booking.result = null; booking.resultKey = null; booking.travelers = 1; booking.payType = "sinal";
    renderBooking(); goBookingStep(1);
  });
  document.getElementById("toStep3").addEventListener("click", async function(){
    var name = document.getElementById("r-name").value.trim();
    var whats = document.getElementById("r-whats").value.trim();
    var email = document.getElementById("r-email").value.trim();
    var notes = document.getElementById("r-notes").value.trim();
    var err = document.getElementById("bookingError");
    var problem = !name ? "Informe o nome do responsável pela reserva."
      : whats.replace(/\D/g,"").length < 10 ? "Informe um WhatsApp válido com DDD."
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Informe um e-mail válido."
      : "";
    if(problem){ err.textContent = problem; err.classList.add("show"); return; }
    err.classList.remove("show");
    var t = bookingTrip(), c = bookingCalc();
    var key = [t.id, booking.travelers, booking.payType, name, whats, email, notes].join("|");
    var result = booking.resultKey === key ? booking.result : null;
    if(!result){
      var btn = document.getElementById("toStep3");
      btn.disabled = true; btn.textContent = "Criando reserva…";
      try{
        result = await api("/api/reservations", { method:"POST", body:{
          tripId: t.id, travelers: booking.travelers, payType: booking.payType,
          nome: name, whatsapp: whats, email: email, notes: notes
        }});
        booking.result = result; booking.resultKey = key; booking.code = result.code;
      }catch(e){
        err.textContent = e.message; err.classList.add("show");
        btn.disabled = false; btn.textContent = "Ver resumo e pagar →";
        return;
      }
      btn.disabled = false; btn.textContent = "Ver resumo e pagar →";
    }
    var total = result.total, due = result.due, rest = total - due;
    var payLabel = booking.payType === "total" ? "Valor total" : "Sinal ("+result.deposit_percent+"%)";
    document.getElementById("bookingSummary").innerHTML =
      '<div class="summary"><dl>'
      + "<div><dt>Roteiro</dt><dd>"+esc(t.nome)+"</dd></div>"
      + "<div><dt>Data</dt><dd>"+esc(fmtRange(t))+(t.duracao?" · "+esc(t.duracao):"")+"</dd></div>"
      + (t.local ? "<div><dt>Local</dt><dd>"+esc(t.local)+"</dd></div>" : "")
      + "<div><dt>Viajantes</dt><dd>"+booking.travelers+" × "+money(t.preco)+"</dd></div>"
      + "<div><dt>Responsável</dt><dd>"+esc(name)+"</dd></div>"
      + "<div><dt>WhatsApp / e-mail</dt><dd>"+esc(whats)+"<br>"+esc(email)+"</dd></div>"
      + (notes ? "<div><dt>Observações</dt><dd>"+esc(notes)+"</dd></div>" : "")
      + "<div><dt>Valor total da reserva</dt><dd>"+money(total)+"</dd></div>"
      + (rest > 0 ? "<div><dt>Restante a combinar</dt><dd>"+money(rest)+"</dd></div>" : "")
      + '<div class="due"><dt>'+payLabel+" a pagar agora</dt><dd>"+money(due)+"</dd></div>"
      + "</dl></div>"
      + ((t.caracteristicas||[]).length ? '<ul class="highlights">'+t.caracteristicas.map(function(x){return "<li>"+esc(x)+"</li>";}).join("")+"</ul>" : "");
    var payment = result.payment || {};
    var checkoutHref = safeUrl(payment.checkout_url);
    var waHref = safeUrl(result.whatsapp_url || payment.whatsapp_url) || "#";
    document.getElementById("bookingPayment").innerHTML =
      '<div class="status-box"><span style="color:var(--muted);font-weight:700">Código da reserva</span>'
      + '<div class="code">'+esc(result.code)+'</div>'
      + (checkoutHref
        ? '<p><b>Status: aguardando confirmação do pagamento.</b> Pague '+money(due)+' com Pix ou cartão no Mercado Pago. A confirmação das vagas é automática quando o pagamento é aprovado.</p>'
          + '<div class="pay-methods"><span>Pix</span><span>Cartão de crédito</span><span>Mercado Pago</span></div>'
          + '<a class="btn btn-brand" style="width:100%;margin-bottom:10px" target="_blank" rel="noopener" href="'+esc(checkoutHref)+'">Pagar '+money(due)+' com Pix ou cartão no Mercado Pago ↗</a>'
        : '<p><b>Status: aguardando link de pagamento.</b> Envie a reserva pelo WhatsApp: a equipe responde com o link de pagamento do Mercado Pago (Pix ou cartão) no valor de '+money(due)+' e confirma suas vagas.</p>'
          + '<div class="pay-methods"><span>Pix</span><span>Cartão de crédito</span><span>Mercado Pago</span></div>')
      + '<a class="btn btn-wa" style="width:100%" target="_blank" rel="noopener" href="'+esc(waHref)+'">Enviar reserva e comprovante no WhatsApp</a>'
      + '<p class="form-note" style="text-align:left">Guarde o código '+esc(result.code)+'. As vagas são confirmadas após o pagamento no Mercado Pago.</p></div>';
    goBookingStep(3);
  });
}


/* ---------------- administração ---------------- */
var adminTab = "viagens", editingTripId = null, editingProductId = null;
var confirmDelete = null, adminImageData = null;
var adminOverlay = document.getElementById("adminOverlay");
async function openAdmin(){
  adminOverlay.classList.add("open"); document.body.style.overflow = "hidden";
  if(adminToken()){
    try{ await loadAdminData(); renderAllPublic(); }
    catch(e){ setAdminToken(""); toast("Sessão expirada. Faça login de novo."); }
  }
  renderAdmin();
  var focusTarget = adminToken() ? document.getElementById("adminClose") : document.getElementById("login-email");
  if(focusTarget) focusTarget.focus();
}
function closeAdmin(){ adminOverlay.classList.remove("open"); document.body.style.overflow = ""; }
document.getElementById("adminOpen").addEventListener("click", openAdmin);
document.getElementById("adminClose").addEventListener("click", closeAdmin);
adminOverlay.addEventListener("click", function(e){ if(e.target === adminOverlay) closeAdmin(); });
document.getElementById("adminTabs").addEventListener("click", function(e){
  var b = e.target.closest("[data-admin-tab]"); if(!b) return;
  adminTab = b.getAttribute("data-admin-tab");
  editingTripId = null; editingProductId = null; confirmDelete = null; adminImageData = null;
  document.querySelectorAll("[data-admin-tab]").forEach(function(x){
    x.setAttribute("aria-pressed", x === b ? "true" : "false");
  });
  renderAdmin();
});
function field(label, id, value, type, extra){
  return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+(type||"text")+'" value="'+esc(value == null ? "" : value)+'" '+(extra||"")+"></div>";
}
function areaField(label, id, value, hint){
  return '<div class="field"><label for="'+id+'">'+label+'</label><textarea id="'+id+'">'+esc(value||"")+"</textarea>"
    + (hint ? '<p style="color:var(--muted);font-size:.84rem;margin:5px 0 0">'+hint+"</p>" : "") + "</div>";
}
function imageFields(currentImg){
  var isData = currentImg && currentImg.indexOf("data:") === 0;
  return '<div class="field"><label for="af-img">Imagem (URL)</label><input id="af-img" type="text" inputmode="url" placeholder="https://… (URL da imagem)" value="'+(isData ? "" : esc(currentImg||""))+'"></div>'
    + '<div class="field"><label for="af-file">…ou enviar imagem do aparelho</label><input id="af-file" type="file" accept="image/*">'
    + '<p style="color:var(--muted);font-size:.84rem;margin:5px 0 0">A imagem enviada é reduzida e guardada no banco de dados.</p>'
    + (currentImg ? '<img id="af-preview" src="'+esc(currentImg)+'" alt="Pré-visualização da imagem" style="width:140px;height:100px;object-fit:cover;border-radius:14px;margin-top:10px">' : '<img id="af-preview" alt="" style="display:none;width:140px;height:100px;object-fit:cover;border-radius:14px;margin-top:10px">')
    + "</div>";
}
function bindImageUpload(){
  var urlInput = document.getElementById("af-img");
  if(urlInput){
    urlInput.addEventListener("input", function(){ adminImageData = null; });
  }
  var input = document.getElementById("af-file"); if(!input) return;
  input.addEventListener("change", function(){
    var file = input.files && input.files[0]; if(!file) return;
    var reader = new FileReader();
    reader.onload = function(){
      var img = new Image();
      img.onload = function(){
        var max = 900, scale = Math.min(1, max / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        adminImageData = canvas.toDataURL("image/jpeg", 0.82);
        var prev = document.getElementById("af-preview");
        prev.src = adminImageData; prev.style.display = "block";
        toast("Imagem carregada ✓ Não esqueça de salvar.");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function collectImage(fallback){
  if(adminImageData) return adminImageData;
  var url = document.getElementById("af-img").value.trim();
  return url || fallback || "/assets/img-453b1f60d268.jpg";
}
function statusPill(t){
  var cls = t.status === "ultimas" ? "warn" : (t.status === "rascunho" || t.status === "esgotado" ? "off" : "");
  return '<span class="status-pill '+cls+'">'+(STATUS_LABEL[t.status]||t.status)+"</span>";
}

function adminLoginHtml(){
  return '<div class="admin-login-badge">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
    + 'Área restrita</div>'
    + '<p class="admin-login-sub">Entre com seu e-mail e senha de administrador para gerenciar viagens, produtos e reservas.</p>'
    + '<form class="admin-form admin-login-form" id="loginForm">'
    + '<div class="field"><label for="login-email">E-mail</label>'
    + '<input id="login-email" type="email" autocomplete="username" placeholder="seu@email.com" required></div>'
    + '<div class="field"><label for="login-pass">Senha</label>'
    + '<div class="pass-wrap">'
    + '<input id="login-pass" type="password" autocomplete="current-password" placeholder="••••••••" required>'
    + '<button type="button" class="pass-toggle" id="togglePass" aria-label="Mostrar senha" aria-pressed="false">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
    + '</button></div></div>'
    + '<div class="form-error" id="loginError" role="alert"></div>'
    + '<button class="btn btn-brand" id="loginSubmit" type="submit">Entrar</button></form>';
}
function renderAdmin(){
  var el = document.getElementById("adminContent");
  var loggedIn = !!adminToken();
  var modal = document.getElementById("adminModal");
  var note = document.getElementById("adminNote");
  if(modal) modal.classList.toggle("admin-login-mode", !loggedIn);
  if(note) note.style.display = loggedIn ? "" : "none";
  document.getElementById("adminTabs").style.display = loggedIn ? "" : "none";
  if(!loggedIn){ el.innerHTML = adminLoginHtml(); bindAdmin(); return; }
  var head = '<div style="display:flex;justify-content:flex-end;margin-bottom:8px">'
    + '<button class="btn btn-outline" id="adminLogout" type="button" style="padding:8px 18px;min-height:40px">Sair</button></div>';
  if(adminTab === "viagens") el.innerHTML = head + adminTripsHtml();
  else if(adminTab === "produtos") el.innerHTML = head + adminProductsHtml();
  else if(adminTab === "pedidos") el.innerHTML = head + adminOrdersHtml();
  else if(adminTab === "reservas") el.innerHTML = head + adminReservationsHtml();
  else el.innerHTML = head + adminConfigHtml();
  bindAdmin();
}
function adminTripsHtml(){
  var html = '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">'
    + '<h4 style="margin:0;font-size:1.15rem">Viagens e passeios ('+DATA.trips.length+')</h4>'
    + '<button class="btn btn-accent" id="adminNewTrip" style="padding:11px 20px;min-height:44px">+ Nova viagem/passeio</button></div>';
  if(editingTripId !== null) html += tripFormHtml(editingTripId === "new" ? null : findTrip(editingTripId));
  html += '<div class="admin-list">' + DATA.trips.slice().sort(function(a,b){ return String(a.inicio||"").localeCompare(String(b.inicio||"")); }).map(function(t){
    var confirming = confirmDelete && confirmDelete.type === "trip" && confirmDelete.id === t.id;
    return '<div class="admin-row"><img src="'+esc(t.img||"/assets/img-453b1f60d268.jpg")+'" alt="">'
      + '<div><h4>'+esc(t.nome)+' '+statusPill(t)+'</h4><p>'+esc(fmtRange(t))+" · "+money(t.preco)+" por pessoa · vagas "+(Number(t.vagasRestantes)||0)+"/"+(Number(t.vagasTotal)||0)+"</p></div>"
      + '<div class="admin-actions">'
      + '<select data-trip-status="'+esc(t.id)+'" aria-label="Status de '+esc(t.nome)+'" style="padding:9px 12px;border:1.5px solid var(--line);border-radius:999px;background:var(--surface);min-height:42px;font-weight:700">'
      + Object.keys(STATUS_LABEL).map(function(s){ return '<option value="'+s+'"'+(t.status===s?" selected":"")+">"+STATUS_LABEL[s]+"</option>"; }).join("")
      + "</select>"
      + '<button data-trip-edit="'+esc(t.id)+'">Editar</button>'
      + '<button data-trip-dup="'+esc(t.id)+'">Duplicar</button>'
      + (confirming
          ? '<button class="danger" data-trip-del-confirm="'+esc(t.id)+'">Confirmar exclusão?</button><button data-cancel-del>Cancelar</button>'
          : '<button class="danger" data-trip-del="'+esc(t.id)+'">Excluir</button>')
      + "</div></div>";
  }).join("") + "</div>"
  + '<p style="color:var(--muted);font-size:.9rem">Viagens com status diferente de “Rascunho” aparecem automaticamente em Próximas saídas e no fluxo de reserva (para todos os visitantes).</p>';
  return html;
}
function tripFormHtml(t){
  t = t || { nome:"", local:"", tipo:"viagem", inicio:"", fim:"", duracao:"", desc:"", caracteristicas:[], incluso:"", naoIncluso:"",
    nivel:"", vagasTotal:20, vagasRestantes:20, encontro:"", levar:"", preco:"", sinalPct:"", mpLink:"", img:"", status:"rascunho" };
  return '<form class="admin-form" id="tripForm"><h4>'+(editingTripId==="new" ? "Nova viagem/passeio" : "Editar: "+esc(t.nome))+'</h4>'
    + '<div class="config-grid">'
    + field("Nome *","af-nome",t.nome) + field("Destino / local","af-local",t.local)
    + '<div class="field"><label for="af-tipo">Tipo</label><select id="af-tipo">'
    + ["viagem","passeio","trilha"].map(function(x){ return '<option value="'+x+'"'+(t.tipo===x?" selected":"")+">"+x+"</option>"; }).join("") + "</select></div>"
    + '<div class="field"><label for="af-status">Status</label><select id="af-status">'
    + Object.keys(STATUS_LABEL).map(function(s){ return '<option value="'+s+'"'+(t.status===s?" selected":"")+">"+STATUS_LABEL[s]+"</option>"; }).join("") + "</select></div>"
    + field("Data de início *","af-inicio",t.inicio,"date") + field("Data de fim","af-fim",t.fim,"date")
    + field("Duração (ex.: 5 dias)","af-duracao",t.duracao) + field("Nível de dificuldade","af-nivel",t.nivel)
    + field("Valor por pessoa (R$) *","af-preco",t.preco,"number",'step="0.01" min="0" inputmode="decimal"')
    + field("Sinal % (vazio = padrão)","af-sinal",t.sinalPct == null ? "" : t.sinalPct,"number",'min="0" max="100" inputmode="numeric"')
    + field("Vagas totais","af-vagas-total",t.vagasTotal,"number",'min="0" inputmode="numeric"')
    + field("Vagas restantes","af-vagas-rest",t.vagasRestantes,"number",'min="0" inputmode="numeric"')
    + field("Ponto de encontro","af-encontro",t.encontro)
    + field("Link de pagamento Mercado Pago","af-mplink",t.mpLink,"text",'placeholder="https://mpago.la/…"')
    + imageFields(t.img)
    + "</div>"
    + areaField("Descrição","af-desc",t.desc)
    + areaField("Características","af-caracteristicas",(t.caracteristicas||[]).join("\n"),"Uma característica por linha.")
    + '<div class="config-grid">'
    + areaField("O que está incluso","af-incluso",t.incluso)
    + areaField("O que não está incluso","af-nao-incluso",t.naoIncluso)
    + "</div>"
    + areaField("O que levar","af-levar",t.levar)
    + '<div class="booking-actions"><button class="btn btn-brand" type="submit">Salvar viagem/passeio</button>'
    + '<button class="btn btn-outline" type="button" id="adminCancelForm">Cancelar</button></div></form>';
}
function adminProductsHtml(){
  var html = '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">'
    + '<h4 style="margin:0;font-size:1.15rem">Produtos da loja ('+DATA.products.length+')</h4>'
    + '<button class="btn btn-accent" id="adminNewProduct" style="padding:11px 20px;min-height:44px">+ Novo produto</button></div>';
  if(editingProductId !== null) html += productFormHtml(editingProductId === "new" ? null : findProduct(editingProductId));
  html += '<div class="admin-list">' + DATA.products.map(function(p){
    var confirming = confirmDelete && confirmDelete.type === "product" && confirmDelete.id === p.id;
    return '<div class="admin-row"><img src="'+esc(p.img||"/assets/img-453b1f60d268.jpg")+'" alt="">'
      + '<div><h4>'+esc(p.nome)+(p.ativo===false?' <span class="status-pill off">Oculto</span>':"")+'</h4><p>'+money(p.preco)
      + ((p.variacoes||[]).length ? " · " + esc(p.variacoes.join(", ")) : "") + "</p></div>"
      + '<div class="admin-actions"><button data-prod-edit="'+esc(p.id)+'">Editar</button>'
      + (confirming
          ? '<button class="danger" data-prod-del-confirm="'+esc(p.id)+'">Confirmar exclusão?</button><button data-cancel-del>Cancelar</button>'
          : '<button class="danger" data-prod-del="'+esc(p.id)+'">Excluir</button>')
      + "</div></div>";
  }).join("") + "</div>";
  return html;
}
function productFormHtml(p){
  p = p || { nome:"", desc:"", preco:"", variacoes:[], estoque:"", mpLink:"", img:"", ativo:true };
  return '<form class="admin-form" id="productForm"><h4>'+(editingProductId==="new" ? "Novo produto" : "Editar: "+esc(p.nome))+'</h4>'
    + '<div class="config-grid">'
    + field("Nome *","af-nome",p.nome)
    + field("Preço (R$) *","af-preco",p.preco,"number",'step="0.01" min="0" inputmode="decimal"')
    + field("Variações (separadas por vírgula)","af-variacoes",(p.variacoes||[]).join(", "))
    + field("Estoque (vazio = sem controle)","af-estoque",p.estoque == null ? "" : p.estoque,"number",'min="0" inputmode="numeric"')
    + field("Link de pagamento Mercado Pago","af-mplink",p.mpLink,"text",'placeholder="https://mpago.la/…"')
    + imageFields(p.img)
    + '<div class="field"><label for="af-ativo">Visível na loja?</label><select id="af-ativo">'
    + '<option value="sim"'+(p.ativo!==false?" selected":"")+'>Sim</option><option value="nao"'+(p.ativo===false?" selected":"")+">Não (oculto)</option></select></div>"
    + "</div>"
    + areaField("Descrição curta","af-desc",p.desc)
    + '<div class="booking-actions"><button class="btn btn-brand" type="submit">Salvar produto</button>'
    + '<button class="btn btn-outline" type="button" id="adminCancelForm">Cancelar</button></div></form>';
}
function adminConfigHtml(){
  var s = DATA.settings;
  return '<form class="admin-form" id="configForm"><h4>Configurações gerais</h4>'
    + '<div class="config-grid">'
    + field("WhatsApp oficial (com DDI e DDD)","cf-whats",s.whatsapp,"tel",'placeholder="5521981895041"')
    + field("E-mail","cf-email",s.email,"email")
    + field("Percentual do sinal padrão (%)","cf-sinal",s.sinalPct,"number",'min="0" max="100" inputmode="numeric"')
    + field("Link geral de pagamento Mercado Pago","cf-mplink",s.mpLinkGeral,"text",'placeholder="https://mpago.la/…"')
    + '<div class="field"><label for="cf-exemplo">Preços e vagas ainda são de exemplo?</label><select id="cf-exemplo"><option value="sim"'+(s.valoresExemplo!==false?" selected":"")+'>Sim — mostrar aviso de exemplo</option><option value="nao"'+(s.valoresExemplo===false?" selected":"")+'>Não — valores oficiais confirmados</option></select></div>'
    + "</div>"
    + '<p style="color:var(--muted);font-size:.92rem">Com MP_ACCESS_TOKEN configurado no servidor, o pagamento usa o Checkout Pro do Mercado Pago (Pix e cartão) com confirmação automática. Os links de pagamento aqui são alternativa quando não há token. Nenhum dado de cartão passa por este site.</p>'
    + '<div class="booking-actions"><button class="btn btn-brand" type="submit">Salvar configurações</button></div></form>';
}
var ORDER_STATUS = { aguardando_pagamento:"Aguardando pagamento", pago:"Pago", cancelado:"Cancelado", expirado:"Expirado", estornado:"Estornado", em_disputa:"Em disputa", enviado:"Enviado", entregue:"Entregue" };
var RES_STATUS = { aguardando_pagamento:"Aguardando pagamento", confirmada:"Confirmada", cancelada:"Cancelada", expirada:"Expirada", estornada:"Estornada", em_disputa:"Em disputa" };
function statusSelect(attr, id, current, labels){
  return '<select '+attr+'="'+esc(id)+'" style="padding:9px 12px;border:1.5px solid var(--line);border-radius:999px;background:var(--surface);min-height:42px;font-weight:700">'
    + Object.keys(labels).map(function(s){ return '<option value="'+s+'"'+(current===s?" selected":"")+">"+labels[s]+"</option>"; }).join("")
    + "</select>";
}
function adminOrdersHtml(){
  if(!ADMIN_ORDERS.length) return '<div class="admin-form"><h4>Pedidos da loja</h4><p style="color:var(--muted)">Nenhum pedido ainda.</p></div>';
  return '<h4 style="margin:0 0 6px;font-size:1.15rem">Pedidos da loja ('+ADMIN_ORDERS.length+')</h4>'
    + '<div class="admin-list">' + ADMIN_ORDERS.map(function(o){
      return '<div class="admin-row"><div><h4>'+esc(o.code)+" · "+esc(o.nome)+'</h4>'
        + "<p>"+o.items.map(function(i){ return i.qty+"x "+esc(i.nome)+(i.variant?" ("+esc(i.variant)+")":""); }).join(", ")
        + " · "+money(o.total)+" · "+esc(o.entrega==="frete"?"Envio (frete a calcular)":"Retirada")
        + "<br>WhatsApp: "+esc(o.whatsapp)+(o.email?" · "+esc(o.email):"")
        + " · pagamento: "+esc(o.payment_status||"pendente")+"</p></div>"
        + '<div class="admin-actions">'+statusSelect("data-order-status", o.id, o.status, ORDER_STATUS)+"</div></div>";
    }).join("") + "</div>"
    + '<p style="color:var(--muted);font-size:.9rem">Marcar como “Pago” baixa o estoque uma única vez. Com o webhook do Mercado Pago ativo, isso acontece sozinho.</p>';
}
function adminReservationsHtml(){
  if(!ADMIN_RESERVATIONS.length) return '<div class="admin-form"><h4>Reservas</h4><p style="color:var(--muted)">Nenhuma reserva ainda.</p></div>';
  return '<h4 style="margin:0 0 6px;font-size:1.15rem">Reservas ('+ADMIN_RESERVATIONS.length+')</h4>'
    + '<div class="admin-list">' + ADMIN_RESERVATIONS.map(function(r){
      return '<div class="admin-row"><div><h4>'+esc(r.code)+" · "+esc(r.roteiro)+'</h4>'
        + "<p>"+r.travelers+" viajante(s) · "+esc(r.nome)+" · total "+money(r.total)
        + " · a pagar "+money(r.due)+" ("+(r.pay_type==="total"?"total":"sinal")+")"
        + "<br>WhatsApp: "+esc(r.whatsapp)+" · "+esc(r.email)
        + (r.notes?"<br>Obs.: "+esc(r.notes):"")
        + " · pagamento: "+esc(r.payment_status||"pendente")+"</p></div>"
        + '<div class="admin-actions">'+statusSelect("data-res-status", r.id, r.status, RES_STATUS)+"</div></div>";
    }).join("") + "</div>"
    + '<p style="color:var(--muted);font-size:.9rem">Marcar como “Confirmada” baixa as vagas uma única vez. Com o webhook do Mercado Pago ativo, isso acontece sozinho.</p>';
}
function renderAllPublic(){
  renderTrips(); renderProducts(); renderBooking(); renderCart(); applySettingsLinks(); updateDestOptions();
}
function updateDestOptions(){
  if(!destSelect) return;
  var current = destSelect.value;
  var opts = ["Ainda não sei — quero uma sugestão"]
    .concat(publishedTrips().map(function(t){ return t.nome + " (" + fmtRange(t) + ")"; }))
    .concat(DESTINOS.map(function(d){ return d.nome; }));
  destSelect.innerHTML = opts.map(function(o){ return '<option value="'+esc(o)+'">'+esc(o)+"</option>"; }).join("");
  if(opts.indexOf(current) > -1) destSelect.value = current;
  updatePreview();
}
async function refreshAdmin(msg){
  try{
    await loadAdminData();
    renderAllPublic(); renderAdmin();
    if(msg) toast(msg);
  }catch(e){
    if(/login|sessão/i.test(e.message)) setAdminToken("");
    renderAdmin(); toast(e.message);
  }
}
function bindAdmin(){
  bindImageUpload();
  var el = document.getElementById("adminContent");

  var togglePass = document.getElementById("togglePass");
  if(togglePass) togglePass.addEventListener("click", function(){
    var inp = document.getElementById("login-pass");
    var show = inp.type === "password";
    inp.type = show ? "text" : "password";
    togglePass.setAttribute("aria-pressed", show ? "true" : "false");
    togglePass.setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha");
    togglePass.innerHTML = show
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  });

  var loginForm = document.getElementById("loginForm");
  if(loginForm) loginForm.addEventListener("submit", async function(e){
    e.preventDefault();
    var errBox = document.getElementById("loginError");
    var submitBtn = document.getElementById("loginSubmit");
    if(errBox){ errBox.classList.remove("show"); errBox.textContent = ""; }
    if(submitBtn){ submitBtn.disabled = true; submitBtn.textContent = "Entrando..."; }
    try{
      var data = await api("/api/admin/login", { method:"POST", body:{
        email: document.getElementById("login-email").value.trim(),
        password: document.getElementById("login-pass").value
      }});
      setAdminToken(data.token);
      await refreshAdmin("Login feito ✓ Bem-vindo(a) à administração.");
    }catch(err){
      if(errBox){ errBox.textContent = err.message; errBox.classList.add("show"); }
      else toast(err.message);
      if(submitBtn){ submitBtn.disabled = false; submitBtn.textContent = "Entrar"; }
    }
  });
  var logout = document.getElementById("adminLogout");
  if(logout) logout.addEventListener("click", async function(){
    setAdminToken("");
    try{ await loadPublicData(); renderAllPublic(); }catch(e){}
    renderAdmin(); toast("Você saiu da administração.");
  });

  var newTrip = document.getElementById("adminNewTrip");
  if(newTrip) newTrip.addEventListener("click", function(){ editingTripId = "new"; adminImageData = null; renderAdmin(); });
  var newProd = document.getElementById("adminNewProduct");
  if(newProd) newProd.addEventListener("click", function(){ editingProductId = "new"; adminImageData = null; renderAdmin(); });
  var cancel = document.getElementById("adminCancelForm");
  if(cancel) cancel.addEventListener("click", function(){ editingTripId = null; editingProductId = null; adminImageData = null; renderAdmin(); });

  el.querySelectorAll("[data-trip-edit]").forEach(function(b){ b.addEventListener("click", function(){
    editingTripId = b.getAttribute("data-trip-edit"); adminImageData = null;
    var t = findTrip(editingTripId);
    if(t && t.img && t.img.indexOf("data:") === 0) adminImageData = t.img;
    renderAdmin();
  });});
  el.querySelectorAll("[data-trip-dup]").forEach(function(b){ b.addEventListener("click", async function(){
    var t = findTrip(b.getAttribute("data-trip-dup")); if(!t) return;
    var copy = clone(t); delete copy.id; delete copy.slug;
    copy.nome = t.nome + " (cópia)"; copy.status = "rascunho";
    try{
      await api("/api/admin/trips", { method:"POST", admin:true, body:copy });
      await refreshAdmin("Viagem duplicada como rascunho ✓");
    }catch(err){ toast(err.message); }
  });});
  el.querySelectorAll("[data-trip-del]").forEach(function(b){ b.addEventListener("click", function(){
    confirmDelete = { type:"trip", id:b.getAttribute("data-trip-del") }; renderAdmin();
  });});
  el.querySelectorAll("[data-trip-del-confirm]").forEach(function(b){ b.addEventListener("click", async function(){
    try{
      await api("/api/admin/trips/" + b.getAttribute("data-trip-del-confirm"), { method:"DELETE", admin:true });
      confirmDelete = null; editingTripId = null;
      await refreshAdmin("Viagem excluída.");
    }catch(err){ toast(err.message); }
  });});
  el.querySelectorAll("[data-trip-status]").forEach(function(sel){ sel.addEventListener("change", async function(){
    var t = findTrip(sel.getAttribute("data-trip-status")); if(!t) return;
    var payload = clone(t); payload.status = sel.value;
    try{
      await api("/api/admin/trips/" + t.id, { method:"PUT", admin:true, body:payload });
      await refreshAdmin("Status atualizado: " + STATUS_LABEL[sel.value]);
    }catch(err){ toast(err.message); renderAdmin(); }
  });});
  el.querySelectorAll("[data-prod-edit]").forEach(function(b){ b.addEventListener("click", function(){
    editingProductId = b.getAttribute("data-prod-edit"); adminImageData = null;
    var p = findProduct(editingProductId);
    if(p && p.img && p.img.indexOf("data:") === 0) adminImageData = p.img;
    renderAdmin();
  });});
  el.querySelectorAll("[data-prod-del]").forEach(function(b){ b.addEventListener("click", function(){
    confirmDelete = { type:"product", id:b.getAttribute("data-prod-del") }; renderAdmin();
  });});
  el.querySelectorAll("[data-prod-del-confirm]").forEach(function(b){ b.addEventListener("click", async function(){
    try{
      await api("/api/admin/products/" + b.getAttribute("data-prod-del-confirm"), { method:"DELETE", admin:true });
      confirmDelete = null; editingProductId = null;
      await refreshAdmin("Produto excluído.");
    }catch(err){ toast(err.message); }
  });});
  el.querySelectorAll("[data-cancel-del]").forEach(function(b){ b.addEventListener("click", function(){
    confirmDelete = null; renderAdmin();
  });});
  el.querySelectorAll("[data-order-status]").forEach(function(sel){ sel.addEventListener("change", async function(){
    try{
      await api("/api/admin/orders/" + sel.getAttribute("data-order-status") + "/status",
        { method:"PATCH", admin:true, body:{ status: sel.value } });
      await refreshAdmin("Pedido atualizado: " + ORDER_STATUS[sel.value]);
    }catch(err){ toast(err.message); renderAdmin(); }
  });});
  el.querySelectorAll("[data-res-status]").forEach(function(sel){ sel.addEventListener("change", async function(){
    try{
      await api("/api/admin/reservations/" + sel.getAttribute("data-res-status") + "/status",
        { method:"PATCH", admin:true, body:{ status: sel.value } });
      await refreshAdmin("Reserva atualizada: " + RES_STATUS[sel.value]);
    }catch(err){ toast(err.message); renderAdmin(); }
  });});

  var tripForm = document.getElementById("tripForm");
  if(tripForm) tripForm.addEventListener("submit", async function(e){
    e.preventDefault();
    var nome = document.getElementById("af-nome").value.trim();
    var inicio = document.getElementById("af-inicio").value;
    if(!nome || !inicio){ toast("Informe pelo menos nome e data de início."); return; }
    var existing = editingTripId !== "new" ? findTrip(editingTripId) : null;
    var sinalRaw = document.getElementById("af-sinal").value;
    var t = {
      nome: nome,
      local: document.getElementById("af-local").value.trim(),
      tipo: document.getElementById("af-tipo").value,
      status: document.getElementById("af-status").value,
      inicio: inicio,
      fim: document.getElementById("af-fim").value || inicio,
      duracao: document.getElementById("af-duracao").value.trim(),
      nivel: document.getElementById("af-nivel").value.trim(),
      preco: parseNum(document.getElementById("af-preco").value),
      sinalPct: sinalRaw === "" ? "" : Math.min(100, Math.max(0, parseNum(sinalRaw))),
      vagasTotal: Math.max(0, parseInt(document.getElementById("af-vagas-total").value,10)||0),
      vagasRestantes: Math.max(0, parseInt(document.getElementById("af-vagas-rest").value,10)||0),
      encontro: document.getElementById("af-encontro").value.trim(),
      mpLink: document.getElementById("af-mplink").value.trim(),
      img: collectImage(existing ? existing.img : ""),
      desc: document.getElementById("af-desc").value.trim(),
      caracteristicas: document.getElementById("af-caracteristicas").value.split("\n").map(function(s){ return s.trim(); }).filter(Boolean),
      incluso: document.getElementById("af-incluso").value.trim(),
      naoIncluso: document.getElementById("af-nao-incluso").value.trim(),
      levar: document.getElementById("af-levar").value.trim()
    };
    try{
      if(existing) await api("/api/admin/trips/" + existing.id, { method:"PUT", admin:true, body:t });
      else await api("/api/admin/trips", { method:"POST", admin:true, body:t });
      editingTripId = null; adminImageData = null;
      await refreshAdmin("Viagem salva no banco ✓ " + (t.status === "rascunho" ? "Está como rascunho (não aparece no site)." : "Já aparece em Próximas saídas e nas reservas."));
    }catch(err){ toast(err.message); }
  });

  var productForm = document.getElementById("productForm");
  if(productForm) productForm.addEventListener("submit", async function(e){
    e.preventDefault();
    var nome = document.getElementById("af-nome").value.trim();
    if(!nome){ toast("Informe o nome do produto."); return; }
    var existing = editingProductId !== "new" ? findProduct(editingProductId) : null;
    var estoqueRaw = document.getElementById("af-estoque").value;
    var p = {
      nome: nome,
      preco: parseNum(document.getElementById("af-preco").value),
      variacoes: document.getElementById("af-variacoes").value.split(",").map(function(s){ return s.trim(); }).filter(Boolean),
      estoque: estoqueRaw === "" ? "" : Math.max(0, parseInt(estoqueRaw,10)||0),
      mpLink: document.getElementById("af-mplink").value.trim(),
      img: collectImage(existing ? existing.img : ""),
      ativo: document.getElementById("af-ativo").value === "sim",
      desc: document.getElementById("af-desc").value.trim()
    };
    try{
      if(existing) await api("/api/admin/products/" + existing.id, { method:"PUT", admin:true, body:p });
      else await api("/api/admin/products", { method:"POST", admin:true, body:p });
      editingProductId = null; adminImageData = null;
      await refreshAdmin("Produto salvo no banco ✓");
    }catch(err){ toast(err.message); }
  });

  var configForm = document.getElementById("configForm");
  if(configForm) configForm.addEventListener("submit", async function(e){
    e.preventDefault();
    var cfSinalRaw = document.getElementById("cf-sinal").value;
    var cfSinal = (cfSinalRaw == null || String(cfSinalRaw).trim() === "") ? 30 : parseNum(cfSinalRaw);
    try{
      await api("/api/admin/settings", { method:"PUT", admin:true, body:{
        whatsapp: document.getElementById("cf-whats").value.replace(/\D/g,""),
        email: document.getElementById("cf-email").value.trim(),
        sinalPct: Math.min(100, Math.max(0, cfSinal)),
        mpLinkGeral: document.getElementById("cf-mplink").value.trim(),
        valoresExemplo: document.getElementById("cf-exemplo").value === "sim"
      }});
      await refreshAdmin("Configurações salvas no banco ✓");
    }catch(err){ toast(err.message); }
  });
}
document.addEventListener("keydown", function(e){
  if(e.key === "Escape"){ closeCart(); closeAdmin(); closeBookingModal(); document.getElementById("checkoutOverlay").classList.remove("open"); }
});

/* inicialização loja/reservas/admin: dados do PostgreSQL via API */
renderAllPublic();
updateCartCount();
loadPublicData().then(function(){
  renderAllPublic();
}).catch(function(){
  toast("Não consegui carregar os dados do servidor. Mostrando conteúdo de reserva.");
});
(function(){
  var params = new URLSearchParams(location.search);
  var pag = params.get("pagamento"), codigo = params.get("codigo");
  if(pag === "sucesso") toast("Pagamento recebido" + (codigo ? " ("+codigo+")" : "") + " ✓ A confirmação chega após a aprovação no Mercado Pago.");
  else if(pag === "pendente") toast("Pagamento pendente" + (codigo ? " ("+codigo+")" : "") + ". Assim que aprovar, confirmamos automaticamente.");
  else if(pag === "falha") toast("O pagamento não foi concluído. Você pode tentar de novo ou chamar no WhatsApp.");
})();


document.getElementById("year").textContent = new Date().getFullYear();

})();
