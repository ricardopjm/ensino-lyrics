"""Gera as artes (1080x1350, exportadas em 2x) e o calendario.csv.  Uso: python3 gerar.py"""
import csv, os, subprocess

AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(AQUI, "html")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

L = ('<svg viewBox="0 0 645 727" width="{w}" height="{h}" style="{s}"><path fill="{c}" d="M18 0H195A18 18 0 0 1 213 18V498A16 16 0 0 0 229 514H416'
     'A16 16 0 0 1 432 530V711A16 16 0 0 1 416 727H272C130 727 0 560 0 463V18A18 18 0 0 1 18 0Z"/><rect x="432" y="295" width="213" height="219" rx="16" fill="{c}"/></svg>')

CSS = """
html,body{margin:0;width:1080px;height:1350px;overflow:hidden}*{box-sizing:border-box}
.art{position:relative;width:1080px;height:1350px;overflow:hidden;font-family:'Space Grotesk',sans-serif;display:flex;flex-direction:column;padding:88px 88px 66px}
.escuro{background:radial-gradient(circle at 88% 6%,rgba(160,60,255,.5),transparent 42%),radial-gradient(circle at 4% 100%,rgba(217,165,91,.22),transparent 44%),#090610;color:#fff}
.claro{background:radial-gradient(circle at 88% 4%,rgba(176,132,232,.6),transparent 52%),radial-gradient(circle at 4% 100%,rgba(190,150,236,.4),transparent 50%),#fff;color:#14091F}
.grid{position:absolute;inset:0;background-size:90px 90px}
.escuro .grid{background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px)}
.claro .grid{background-image:linear-gradient(rgba(103,42,130,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(103,42,130,.07) 1px,transparent 1px)}
.art>*:not(.grid){position:relative}
header{display:flex;justify-content:space-between;align-items:center}
.tag{border:2px solid #B44CFF;border-radius:99px;padding:12px 26px;font-size:17px;letter-spacing:.24em;text-transform:uppercase;font-weight:700}
.escuro .tag{color:#E7C9FF;box-shadow:0 0 22px rgba(180,76,255,.55)}.claro .tag{color:#672A82}
h1{margin:70px 0 0;font-family:Unbounded,sans-serif;font-weight:900;letter-spacing:-.02em;text-transform:uppercase;line-height:1.07}
h1 em{font-style:normal;-webkit-background-clip:text;background-clip:text;color:transparent}
.escuro h1 em{background-image:linear-gradient(90deg,#F5D9A5,#D9A55B)}.claro h1 em{background-image:linear-gradient(90deg,#672A82,#A24BFF)}
.corpo{flex:1;display:flex;flex-direction:column;justify-content:flex-end;padding-bottom:62px}
.lead{font-size:38px;line-height:1.38;margin:0 0 40px;max-width:880px}
.escuro .lead{color:#EDE3F7}.claro .lead{color:#5A4D66}
.faixa{display:flex;align-items:center;gap:32px;min-height:112px;padding:18px 40px;margin-top:18px;border-radius:18px 18px 18px 56px;
 background:linear-gradient(135deg,#7D35AD,#5B2084);color:#F0C98A}
.claro .faixa{box-shadow:0 16px 30px -10px rgba(70,25,110,.5)}
.escuro .faixa{background:#1B0F2A;border:1px solid rgba(255,255,255,.1)}
.faixa b{font-family:Unbounded,sans-serif;font-weight:900;font-size:25px;color:#E3B26B}
.faixa span{font-family:Unbounded,sans-serif;font-weight:800;font-size:31px;line-height:1.25}
.cartao{background:#140A1E;color:#fff;border:3px solid #B44CFF;box-shadow:0 0 40px rgba(180,76,255,.5);border-radius:30px 30px 30px 150px;padding:56px 64px 62px}
.cartao small{display:block;font-size:21px;letter-spacing:.24em;text-transform:uppercase;font-weight:700;color:#E7C9FF;margin-bottom:14px}
.cartao strong{display:block;font-family:Unbounded,sans-serif;font-weight:900;font-size:54px;line-height:1.16;color:#F0C98A}
.cartao div+div{margin-top:38px}
.selo{align-self:flex-start;background:linear-gradient(120deg,#E3B26B,#CE9650);color:#1A0F08;font-family:Unbounded,sans-serif;font-weight:800;
 font-size:38px;line-height:1.25;padding:30px 52px;border-radius:24px 24px 24px 70px;transform:rotate(-2deg);margin-top:44px}
footer{text-align:center;font-size:23px;letter-spacing:.14em;font-weight:700}
.escuro footer{color:#E7C9FF}.claro footer{color:#672A82}
footer i{font-style:normal;opacity:.5;margin:0 14px}
"""

def lead(t): return f'<p class="lead">{t}</p>'
def faixas(*itens): return "".join(f'<div class="faixa"><b>{i:02d}</b><span>{t}</span></div>' for i, t in enumerate(itens, 1))
def cartao(*pares): return '<div class="cartao">' + "".join(f"<div><small>{a}</small><strong>{b}</strong></div>" for a, b in pares) + "</div>"
def selo(t): return f'<div class="selo">{t}</div>'

TAGS = "\n\n#professordemusica #aulademusica #saojosedoscampos"
PERGUNTA = "Caixinha de perguntas"

# data, versao, etiqueta, titulo, tamanho do titulo, corpo, tema, legenda
POSTS = [
 ("2026-12-14", "escuro", PERGUNTA, "Como<br>funciona<br>a <em>Lyrics?</em>", 104,
  lead("Uma sala completa onde professores de música dão aula.") + faixas("O professor reserva o horário fixo", "O aluno vem até ele", "A sala já está pronta"),
  "Como funciona", "Como funciona a Lyrics? É um coworking mensal para quem ensina música: o professor reserva horários fixos e atende os alunos em uma sala completa, em São José dos Campos. Conheça: link na bio."),
 ("2026-12-16", "claro", PERGUNTA, "O que a sala<br><em>disponibiliza?</em>", 84,
  faixas("TV", "Ar-condicionado", "Instrumentos", "Amplificadores") + selo("É chegar e dar a aula."),
  "Estrutura", "O que a sala disponibiliza? TV para partitura, videoaula e play-along, ar-condicionado, instrumentos e amplificadores. Tudo pronto para você ensinar."),
 ("2026-12-17", "escuro", PERGUNTA, "Sou professor.<br>Como <em>entro?</em>", 80,
  faixas("Escolha o seu horário fixo", "Confirme a reserva", "Chegue e ensine") + selo("Venha conhecer a sala."),
  "Para professores", "Sou professor, como entro na Lyrics? Escolha o horário fixo na grade, confirme a reserva e comece a dar aula. Quer ver a sala antes? Chame no WhatsApp pelo link da bio."),
 ("2026-12-21", "claro", PERGUNTA, "Quero aprender<br>um instrumento.<br><em>Por onde<br>começo?</em>", 73,
  faixas("Toque no link da bio", "Escolha o professor", "Combine o horário e venha"),
  "Quero aprender", "Quero aprender um instrumento, por onde começo? Toque no link da bio, em Agendar uma aula, escolha o professor e o instrumento e combine o horário."),
 ("2026-12-23", "escuro", PERGUNTA, "Preciso ter<br>o <em>instrumento?</em>", 78,
  lead("A sala tem instrumentos e amplificadores.") + cartao(("Antes da primeira aula", "Confirme com o seu professor.")),
  "Instrumento", "Preciso ter o instrumento? A sala da Lyrics tem instrumentos e amplificadores. Antes da primeira aula, confirme com o professor o que levar."),
 ("2026-12-24", "claro", "Natal", "Feliz<br><em>Natal.</em>", 150,
  lead("Que não falte música por aí.") + selo("Um abraço da Lyrics."),
  "Natal", "Feliz Natal. Que não falte música por aí."),
 ("2026-12-28", "escuro", PERGUNTA, "Dá para usar<br>a sala <em>fora<br>das aulas?</em>", 90,
  lead("Dá. Nos horários livres, a reserva é por hora.") + faixas("Ensaio de projetos menores", "Estudo", "Vídeos para a internet"),
  "Por hora", "Dá para usar a sala fora das aulas? Dá. Nos horários livres, reserve por hora para ensaio de projetos menores, estudo ou gravar vídeos para a internet. Chame no WhatsApp pelo link da bio."),
 ("2026-12-30", "claro", PERGUNTA, "Qual é o<br><em>horário?</em>", 116,
  cartao(("Segunda a sexta", "9h às 22h"), ("Sábado", "9h às 18h"), ("Domingo", "Fechado")),
  "Horário", "Qual é o horário de funcionamento? Segunda a sexta das 9h às 22h, sábado das 9h às 18h. Domingo fechado."),
 ("2026-12-31", "escuro", "Boas festas", "Boas<br><em>festas.</em>", 138,
  lead("Obrigado por estar com a gente neste começo.") + selo("Até 2027."),
  "Boas festas", "Boas festas. Obrigado por estar com a gente neste começo. Que 2027 venha com muita música."),
 ("2027-01-04", "claro", "Ano novo", "Ano novo.<br><em>Projeto<br>novo.</em>", 108,
  faixas("O instrumento que ficou parado", "A música que você quer tocar", "A ideia que ficou na gaveta") + selo("Comece agora."),
  "Projeto novo", "Ano novo, projeto novo. Tire o instrumento do canto, aprenda aquela música, tire a ideia da gaveta. Para começar a ter aulas, toque no link da bio."),
 ("2027-01-06", "escuro", "Autocuidado", "Estudar<br>música é<br><em>se cuidar.</em>", 100,
  lead("Um horário na semana que é só seu.") + faixas("Uma pausa na rotina", "Foco em uma coisa de cada vez", "O prazer de ver a evolução"),
  "Autocuidado", "Estudar música é se cuidar. É um horário na semana só seu: uma pausa na rotina, foco e o prazer de ver a própria evolução. Escolha seu professor pelo link da bio."),
 ("2027-01-07", "claro", "Janeiro", "Pegue<br>firme já em<br><em>janeiro.</em>", 90,
  faixas("Escolha o instrumento", "Fale com um professor", "Reserve um horário na sua semana") + selo("O ano começa agora."),
  "Janeiro", "Não deixe para depois. Escolha o instrumento, fale com um professor e comece a estudar já em janeiro. Link na bio."),
 ("2027-01-11", "escuro", PERGUNTA, "Onde<br><em>fica?</em>", 140,
  cartao(("Endereço", "Av. Cassiopéia<br>118, Sala 3"), ("Bairro", "Jardim Satélite,<br>São José<br>dos Campos")),
  "Endereço", "Onde fica? Av. Cassiopéia, 118, Sala 3, Jardim Satélite, São José dos Campos. O mapa está no link da bio."),
 ("2027-01-13", "claro", PERGUNTA, "Aluno paga<br>mensalidade<br>para a <em>Lyrics?</em>", 86,
  faixas("O aluno combina o valor com o professor", "O professor reserva o horário na sala"),
  "Mensalidade", "Aluno paga mensalidade para a Lyrics? Não. O valor das aulas é combinado direto com o professor. Quem reserva o horário na sala é ele."),
 ("2027-01-14", "escuro", PERGUNTA, "A aula é<br><em>presencial?</em>", 98,
  lead("Sim. As aulas acontecem na sala da Lyrics, no Jardim Satélite, em São José dos Campos.") + selo("Venha conhecer."),
  "Presencial", "A aula é presencial? Sim, na sala da Lyrics, no Jardim Satélite, em São José dos Campos."),
]

os.makedirs(HTML, exist_ok=True)
linhas = []
for data, versao, etiqueta, titulo, tam, corpo, tema, legenda in POSTS:
    cor, brilho = ("#fff", "filter:drop-shadow(0 0 16px rgba(180,76,255,.9))") if versao == "escuro" else ("#672A82", "")
    pagina = (f'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@800;900'
              f'&family=Space+Grotesk:wght@400;500;700&display=swap" rel="stylesheet"><style>{CSS}</style></head><body><div class="art {versao}"><div class="grid"></div>'
              f'<header>{L.format(w=54, h=61, c=cor, s=brilho)}<div class="tag">{etiqueta}</div></header><h1 style="font-size:{tam}px">{titulo}</h1>'
              f'<div class="corpo">{corpo}</div><footer>@ensino.lyrics<i>·</i>ensinolyrics.com.br</footer></div></body></html>')
    arq = os.path.join(HTML, f"{data}.html")
    open(arq, "w").write(pagina)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1080,1350",
                    "--virtual-time-budget=15000", f"--screenshot={os.path.join(AQUI, data + '.png')}", "file://" + arq], check=True, capture_output=True)
    linhas.append((data, f"{data}.png", tema, (legenda + TAGS).replace("\n\n", " ")))

with open(os.path.join(AQUI, "..", "calendario.csv"), "w", newline="") as f:
    w = csv.writer(f, delimiter=";")
    w.writerow(("data", "arquivo", "tema", "legenda"))
    w.writerows(linhas)
print(len(linhas), "artes")
