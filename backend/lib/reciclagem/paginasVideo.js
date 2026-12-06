// Páginas de VÍDEO de curiosidade (06/12/2026). O Pedro pediu Reels como os que deram certo no perfil dele: vídeo curto
// de outra página que se entende sem a fala (máquina antiga, engenharia, carro clássico, como é feito, história, marca,
// invenção), com a headline dele em cima e a legenda contando a história. Lista levantada em rankings públicos
// (HypeAuditor, Feedspot e outros; a fonte de cada uma está no campo `fonte`). Nacionais e internacionais.
// O radar lê estas primeiro e os vídeos delas têm prioridade na fila do repost. A Meta recusa sozinha @ que não existe
// ou perfil que não é profissional (fica registrado em Reciclagem → Contas); o Pedro tira ou põe páginas por lá.
// Ficaram fora do levantamento: páginas de notícia ou que dependem de alguém falando (Insider, HISTORY, Antiques
// Roadshow, museu) e perfis pessoais brasileiros sem confirmação do formato.
const PAGINAS_VIDEO = [
  {"handle": "howthingsarebuilld", "nome": "how things are build ?", "idioma": "en", "seguidores": "8,4 mi", "tema": "como coisas são construídas", "fonte": "https://hypeauditor.com/top-instagram-architecture-urban-design-brazil/"},
  {"handle": "interestingengineering", "nome": "Interesting Engineering", "idioma": "en", "seguidores": "4,3 mi", "tema": "engenharia, invenções e máquinas", "fonte": "https://creatordb.app/creatorstats/interestingengineering/"},
  {"handle": "howallstuffworks", "nome": "How All Stuff Works", "idioma": "en", "seguidores": "4,6 mi", "tema": "como as coisas funcionam", "fonte": "https://hypeauditor.com/top-instagram-machinery-technologies-india/"},
  {"handle": "engineering.concepts", "nome": "Engineering Concepts", "idioma": "en", "seguidores": "1,7 mi", "tema": "mecanismos de engenharia", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "science_engineering_new", "nome": "Science & Engineering", "idioma": "en", "seguidores": "1,1 mi", "tema": "ciência e engenharia", "fonte": "https://hypeauditor.com/top-instagram-machinery-technologies-india/"},
  {"handle": "ingegneria.italia", "nome": "Ingegneria Italia", "idioma": "it", "seguidores": "1,4 mi", "tema": "engenharia, máquinas e obras", "fonte": "https://hypeauditor.com/top-instagram-machinery-technologies-italy/"},
  {"handle": "engineering.village", "nome": "Engineering & Innovation", "idioma": "en", "seguidores": "766 mil", "tema": "engenharia e inovação", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "engineeringandarchitecture", "nome": "Engineering and Architecture", "idioma": "en", "seguidores": "752 mil", "tema": "megaobras e engenharia", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "gaugehow", "nome": "GaugeHow Engineering", "idioma": "en", "seguidores": "685 mil", "tema": "mecanismos de engenharia", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "engineering.viral", "nome": "Engineering Viral", "idioma": "en", "seguidores": "578 mil", "tema": "vídeos virais de engenharia", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "engineering.highlights", "nome": "Engineering Highlights", "idioma": "en", "seguidores": "553 mil", "tema": "máquinas e engenharia", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "engineeringiga", "nome": "Engineering & Industrial", "idioma": "en", "seguidores": "506 mil", "tema": "processos industriais e fábricas", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "engineeringaggle", "nome": "Engineering and Technology", "idioma": "en", "seguidores": "463 mil", "tema": "engenharia e tecnologia", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "heavymachinery", "nome": "HEAVY MACHINERY", "idioma": "en", "seguidores": "445 mil", "tema": "máquinas pesadas", "fonte": "https://hypeauditor.com/top-instagram-machinery-technologies-spain/"},
  {"handle": "engineeringmindset", "nome": "Engineering Mindset", "idioma": "en", "seguidores": "349 mil", "tema": "como funcionam máquinas", "fonte": "https://hypeauditor.com/instagram-category-engineering/"},
  {"handle": "ecoinventos", "nome": "EcoInventos", "idioma": "es", "seguidores": "583 mil", "tema": "invenções engenhosas", "fonte": "https://hypeauditor.com/top-instagram-science-spain/"},
  {"handle": "classics_culture", "nome": "Classic Cars Culture", "idioma": "en", "seguidores": "1,1 mi", "tema": "carros clássicos", "fonte": "https://hypeauditor.com/instagram-category-classic-cars"},
  {"handle": "petrolicious", "nome": "Petrolicious", "idioma": "en", "seguidores": "777 mil", "tema": "carros clássicos", "fonte": "https://creatordb.app/creatorstats/petrolicious/"},
  {"handle": "classicusacars", "nome": "Classic Cars", "idioma": "en", "seguidores": "747 mil", "tema": "clássicos americanos", "fonte": "https://hypeauditor.com/instagram-category-classic-cars"},
  {"handle": "classiccarspics", "nome": "Classic Cars", "idioma": "en", "seguidores": "491 mil", "tema": "carros clássicos e vintage", "fonte": "https://hypeauditor.com/instagram-category-classic-cars"},
  {"handle": "oldtimegarage", "nome": "Vintage & Classic Cars", "idioma": "en", "seguidores": "481 mil", "tema": "carros de época", "fonte": "https://hypeauditor.com/instagram-category-classic-cars"},
  {"handle": "713classiccars", "nome": "713 Classic Cars", "idioma": "en", "seguidores": "430 mil", "tema": "clássicos americanos", "fonte": "https://hypeauditor.com/instagram-category-classic-cars"},
  {"handle": "hagerty", "nome": "Hagerty", "idioma": "en", "seguidores": "972 mil", "tema": "história de carros clássicos", "fonte": "https://creatordb.app/creatorstats/hagerty/"},
  {"handle": "jonnysgarage", "nome": "Jonas Lach", "idioma": "en", "seguidores": "302 mil", "tema": "carros pré-guerra e vintage", "fonte": "https://hypeauditor.com/instagram-category-classic-cars"},
  {"handle": "historyphotographed", "nome": "History Photographed", "idioma": "en", "seguidores": "9,5 mi", "tema": "imagens e vídeos históricos", "fonte": "https://creatordb.app/creatorstats/historyphotographed/"},
  {"handle": "historycoolkids", "nome": "History Cool Kids", "idioma": "en", "seguidores": "2,3 mi", "tema": "fatos e imagens históricas", "fonte": "https://creatordb.app/creatorstats/historycoolkids/"},
  {"handle": "ancient.scientist", "nome": "Ancient Scientist", "idioma": "en", "seguidores": "1,3 mi", "tema": "objetos e sítios antigos", "fonte": "https://heepsy.com/top-instagram/history"},
  {"handle": "atlasobscura", "nome": "Atlas Obscura", "idioma": "en", "seguidores": "571 mil", "tema": "lugares e objetos curiosos", "fonte": "https://creatordb.app/creatorstats/atlasobscura/"},
  {"handle": "curiosidades", "nome": "Curiosidades", "idioma": "pt", "seguidores": "372 mil", "tema": "curiosidades do mundo", "fonte": "https://creatordb.app/creatorstats/curiosidades/"},
  {"handle": "archeo.photo", "nome": "Archaeological Photography", "idioma": "en", "seguidores": "339 mil", "tema": "arqueologia", "fonte": "https://hypeauditor.com/instagram-category-archeology"},
  {"handle": "discovertheplanet", "nome": "Discover The Planet", "idioma": "en", "seguidores": "371 mil", "tema": "lugares do planeta", "fonte": "https://hypeauditor.com/instagram-category-geography/"},
  {"handle": "sciencefunn", "nome": "Science Is Fun", "idioma": "en", "seguidores": "2,8 mi", "tema": "experimentos visuais", "fonte": "https://hypeauditor.com/top-instagram-science-united-states/"},
  {"handle": "lafisicachecipiace", "nome": "La Fisica Che Ci Piace", "idioma": "it", "seguidores": "3,4 mi", "tema": "física e fenômenos curiosos", "fonte": "https://hypeauditor.com/top-instagram-education/"},
  {"handle": "physicsuncovered", "nome": "Physics Uncovered", "idioma": "en", "seguidores": "1,4 mi", "tema": "física em vídeo", "fonte": "https://hypeauditor.com/instagram-category-physics/"},
  {"handle": "explaining__science", "nome": "Universe | Science | Technology", "idioma": "en", "seguidores": "704 mil", "tema": "ciência e tecnologia", "fonte": "https://hypeauditor.com/top-instagram-science-united-states/"},
  {"handle": "weirdphysics", "nome": "Physics Videos", "idioma": "en", "seguidores": "387 mil", "tema": "física curiosa", "fonte": "https://hypeauditor.com/instagram-category-physics/"},
  {"handle": "la_ciencia_dice", "nome": "La Ciencia Dice", "idioma": "es", "seguidores": "6,4 mi", "tema": "curiosidades científicas", "fonte": "https://hypeauditor.com/top-instagram-science-spain/"},
  {"handle": "geopop", "nome": "Geopop", "idioma": "it", "seguidores": "4,3 mi", "tema": "ciência e curiosidades", "fonte": "https://creatordb.app/creatorstats/geopop/"},
  {"handle": "focus_ita", "nome": "Focus", "idioma": "it", "seguidores": "1,3 mi", "tema": "ciência e curiosidades", "fonte": "https://hypeauditor.com/top-instagram-science-italy/"},
  {"handle": "muyinteresante_revista", "nome": "Muy Interesante", "idioma": "es", "seguidores": "766 mil", "tema": "curiosidades e ciência", "fonte": "https://hypeauditor.com/top-instagram-science-mexico/"},
  {"handle": "historytubeitalia", "nome": "History Tube", "idioma": "it", "seguidores": "521 mil", "tema": "reconstituições históricas", "fonte": "https://hypeauditor.com/top-instagram-science-italy/"},
  {"handle": "tudo_e_geografia", "nome": "TUDO É GEOGRAFIA", "idioma": "pt", "seguidores": "586 mil", "tema": "curiosidades de geografia", "fonte": "https://hypeauditor.com/top-instagram-science-brazil/"},
  {"handle": "warbirdlovers", "nome": "Warbirdlovers", "idioma": "en", "seguidores": "242 mil", "tema": "aviões antigos", "fonte": "https://hypeauditor.com/top-instagram-machinery-technologies-united-kingdom"},
  {"handle": "ingenierie.france", "nome": "Ingénierie France", "idioma": "fr", "seguidores": "245 mil", "tema": "engenharia e máquinas", "fonte": "https://hypeauditor.com/top-instagram-machinery-technologies-france/"},
];

module.exports = { PAGINAS_VIDEO };
