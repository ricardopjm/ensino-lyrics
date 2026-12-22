"""Artes da Lyrics, uma composicao por post (1080x1350, export 2x).
Uso: python3 gerar2.py            (todas)
     python3 gerar2.py 2026-12-24  (so uma)
O calendario.csv (datas e legendas) nao e alterado por este script."""
import math, os, random, subprocess, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(AQUI, "html")
FOTOS = "file:///Volumes/HD-PJM/CLAUDE/Lyrics/site-lyrics/img/"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

PRETO, ROXO, NEON, AMBAR, CREME, TINTA = "#090610", "#672A82", "#B44CFF", "#E3B26B", "#F5D9A5", "#14091F"

BASE = """
html,body{margin:0;width:1080px;height:1350px;overflow:hidden}*{box-sizing:border-box;margin:0;padding:0}
.art{position:relative;width:1080px;height:1350px;overflow:hidden;font-family:'Space Grotesk',sans-serif}
.a{position:absolute}.u{font-family:Unbounded,sans-serif;font-weight:900;text-transform:uppercase;letter-spacing:-.02em;line-height:1.02}
.amb{background:linear-gradient(90deg,#F5D9A5,#D9A55B);-webkit-background-clip:text;background-clip:text;color:transparent}
.rox{background:linear-gradient(90deg,#672A82,#A24BFF);-webkit-background-clip:text;background-clip:text;color:transparent}
.cap{font-size:22px;letter-spacing:.24em;text-transform:uppercase;font-weight:700}
"""

def logo(x, y, cor="#fff", w=54):
    return (f'<svg class="a" style="left:{x}px;top:{y}px" viewBox="0 0 645 727" width="{w}" height="{round(w*727/645)}"><path fill="{cor}" d="M18 0H195A18 18 0 0 1 213 18V498'
            'A16 16 0 0 0 229 514H416A16 16 0 0 1 432 530V711A16 16 0 0 1 416 727H272C130 727 0 560 0 463V18A18 18 0 0 1 18 0Z"/>'
            f'<rect x="432" y="295" width="213" height="219" rx="16" fill="{cor}"/></svg>')

def rodape(cor="#E7C9FF", y=1282, alinhar="center"):
    return (f'<div class="a" style="left:80px;right:80px;top:{y}px;text-align:{alinhar};font-size:23px;letter-spacing:.14em;font-weight:700;color:{cor}">'
            '@ensino.lyrics<span style="opacity:.5;margin:0 14px">·</span>ensinolyrics.com.br</div>')

def t(x, y, tam, texto, cor="#fff", extra=""):
    return f'<div class="a u" style="left:{x}px;top:{y}px;font-size:{tam}px;color:{cor};white-space:nowrap;{extra}">{texto}</div>'

def p(x, y, w, tam, texto, cor="#fff", extra=""):
    return f'<div class="a" style="left:{x}px;top:{y}px;width:{w}px;font-size:{tam}px;line-height:1.35;color:{cor};{extra}">{texto}</div>'

def caixa(x, y, w, h, estilo, dentro=""):
    return f'<div class="a" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;{estilo}">{dentro}</div>'

def foto(x, y, w, h, nome, pos="center", estilo=""):
    return caixa(x, y, w, h, f"background:url('{FOTOS}{nome}') {pos}/cover;{estilo}")

def svg(corpo, extra=""):
    return f'<svg class="a" style="left:0;top:0;{extra}" width="1080" height="1350" viewBox="0 0 1080 1350">{corpo}</svg>'


# 14/12  L gigante e caminho em zigue-zague
def a1214():
    s = logo(520, -40, "#2A1140", 700) + logo(80, 80)
    s += t(80, 190, 80, "Como funciona") + t(80, 280, 150, '<span class="amb">a Lyrics?</span>', extra="font-size:122px")
    s += svg(f'<path d="M180 590C180 700 860 640 860 790S200 840 200 1000" fill="none" stroke="{NEON}" stroke-width="5" stroke-dasharray="2 20" stroke-linecap="round"/>')
    for x, y, n, txt in [(80, 500, "1", "O professor reserva<br>o horário fixo"), (460, 740, "2", "O aluno vem<br>até ele"), (100, 970, "3", "A sala já está<br>pronta")]:
        s += caixa(x, y, 540, 168, f"background:#fff;color:{TINTA};border-radius:26px 26px 26px 80px;box-shadow:0 24px 50px rgba(0,0,0,.55)",
                   f'<div class="a u" style="left:44px;top:42px;font-size:80px;color:{ROXO}">{n}</div><div class="a" style="left:150px;top:46px;font-size:31px;font-weight:700;line-height:1.28;white-space:nowrap">{txt}</div>')
    return PRETO, s + rodape()


# 16/12  mosaico de blocos com icones
def a1216():
    s = t(80, 86, 54, "O que tem", TINTA) + t(80, 148, 100, '<span class="rox">na sala?</span>') + logo(940, 92, ROXO)
    def ic(d, cor, x, y, tam=130):
        return f'<svg class="a" style="left:{x}px;top:{y}px" width="{tam}" height="{tam}" viewBox="0 0 100 100" fill="none" stroke="{cor}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">{d}</svg>'
    nome = lambda txt, cor, tam=38: f'<div class="a u" style="left:40px;bottom:36px;font-size:{tam}px;color:{cor}">{txt}</div>'
    tv = '<rect x="6" y="20" width="88" height="54" rx="6"/><path d="M34 90h32M50 74v16"/><path d="M42 36l20 11-20 11z"/>'
    ac = '<rect x="6" y="14" width="88" height="34" rx="8"/><path d="M18 36h64"/><path d="M26 60c0 12-10 10-10 22M50 60c0 12 10 14 0 28M74 60c0 12 10 10 10 22"/>'
    gt = '<path d="M62 38l22-22M80 10l10 10"/><path d="M62 38c-8-6-18-2-20 6-2 6-10 4-18 10-10 8-8 22 2 30s24 8 30-4c4-8 0-14 8-18s10-14-2-24z"/><circle cx="42" cy="66" r="7"/>'
    am = '<rect x="14" y="8" width="72" height="24" rx="5"/><path d="M26 20h2M42 20h2M58 20h2M74 20h0"/><rect x="6" y="38" width="88" height="56" rx="7"/><circle cx="29" cy="66" r="15"/><circle cx="71" cy="66" r="15"/>'
    s += caixa(80, 320, 560, 440, f"background:{ROXO};border-radius:34px", ic(tv, CREME, 40, 50, 230) + nome("TV", CREME, 80))
    s += caixa(660, 320, 340, 440, "background:#EFE4FA;border-radius:34px 34px 170px 34px", ic(ac, ROXO, 40, 44, 170) + nome("Ar-<br>condi-<br>cionado", ROXO, 36))
    s += caixa(80, 780, 380, 440, f"background:{TINTA};border-radius:34px 34px 34px 150px", ic(gt, AMBAR, 90, 50, 240) + f'<div class="a u" style="left:100px;bottom:52px;font-size:28px;color:#fff">Instru-<br>mentos</div>')
    s += caixa(480, 780, 520, 440, f"background:{AMBAR};border-radius:34px", ic(am, "#1A0F08", 250, 40, 220) + nome("Amplifi-<br>cadores", "#1A0F08", 50))
    return "#fff", s + rodape(ROXO)


# 17/12  grade da semana com o horario em destaque
def a1217():
    s = logo(80, 80) + p(660, 98, 340, 22, "Para professores", "#E7C9FF", "text-align:right;letter-spacing:.24em;text-transform:uppercase;font-weight:700")
    s += t(80, 200, 74, "Tem um horário") + t(80, 282, 74, '<span class="amb">esperando</span>') + t(80, 364, 74, "você.")
    dias, horas = ["SEG", "TER", "QUA", "QUI", "SEX"], ["14h", "15h", "16h", "17h", "18h"]
    for i, d in enumerate(dias):
        s += p(190 + i * 165, 520, 150, 22, d, "#BFA9D6", "text-align:center;font-weight:700;letter-spacing:.2em")
    ocupados = {(0, 1), (1, 3), (3, 0), (4, 2), (1, 0), (4, 4), (0, 3), (3, 4)}
    for j, h in enumerate(horas):
        s += p(80, 592 + j * 112, 90, 24, h, "#BFA9D6", "font-weight:700")
        for i in range(5):
            if (i, j) == (2, 2):
                continue
            cor = "#3A1857" if (i, j) in ocupados else "rgba(255,255,255,.05)"
            s += caixa(190 + i * 165, 560 + j * 112, 150, 96, f"background:{cor};border:1px solid rgba(255,255,255,.1);border-radius:18px")
    s += caixa(486, 756, 218, 152, f"background:linear-gradient(120deg,#E3B26B,#CE9650);border-radius:24px 24px 24px 70px;transform:rotate(-6deg);box-shadow:0 0 60px rgba(227,178,107,.6);display:flex;align-items:center;justify-content:center;text-align:center",
               '<div class="u" style="font-size:30px;color:#1A0F08">Seu<br>horário</div>')
    s += p(80, 1150, 920, 34, "Escolha o horário fixo, confirme a reserva e ensine. <b style='color:#F5D9A5'>Venha conhecer a sala.</b>", "#EDE3F7")
    return PRETO, s + rodape()


# 21/12  conversa de mensagens
def a1221():
    s = logo(513, 74, ROXO)
    s += p(80, 168, 920, 22, "hoje", "#8D7C9E", "text-align:center")
    def balao(y, x, w, h, texto, meu=False, tam=34):
        est = (f"background:{ROXO};color:#fff;border-radius:40px 40px 10px 40px" if meu else "background:#fff;color:#14091F;border-radius:40px 40px 40px 10px")
        return caixa(x, y, w, h, est + ";box-shadow:0 18px 36px -14px rgba(70,25,110,.45);padding:30px 42px", f'<div style="font-size:{tam}px;line-height:1.3">{texto}</div>')
    s += balao(220, 80, 880, 330, '<span class="u" style="display:block;font-size:56px;line-height:1.12">Quero aprender<br>um instrumento.<br><span class="rox">Por onde<br>começo?</span></span>')
    s += balao(590, 330, 670, 112, "Toque no link da bio.", True)
    s += balao(724, 250, 750, 158, "Escolha o professor e o instrumento que você quer.", True)
    s += balao(904, 360, 640, 112, "Combine o horário e venha.", True)
    s += balao(1060, 80, 300, 130, "", False)
    s += "".join(caixa(160 + i * 52, 1112, 30, 30, f"background:{NEON};border-radius:50%;opacity:{.35 + i * .3}") for i in range(3))
    return "linear-gradient(180deg,#F4ECFC,#E2D0F6)", s + rodape(ROXO)


# 23/12  foto cheia, texto embaixo
def a1223():
    s = foto(0, 0, 1080, 1350, "8197227.jpg", "center 70%")
    s += caixa(0, 0, 1080, 1350, "background:linear-gradient(180deg,rgba(9,6,16,.94) 0%,rgba(9,6,16,.55) 30%,rgba(30,8,50,.05) 52%,rgba(9,6,16,.9) 80%,#090610 100%)")
    s += logo(80, 80) + t(80, 190, 62, "Não tem") + t(80, 262, 62, "instrumento") + t(80, 334, 62, '<span class="amb">em casa?</span>')
    s += t(80, 970, 92, "Venha assim") + t(80, 1068, 92, "mesmo.")
    s += p(80, 1180, 920, 31, "A sala tem instrumentos e amplificadores. Confirme com o seu professor.", "#EDE3F7")
    return PRETO, s + rodape(y=1288)


# 24/12  arvore de Natal feita de barras de equalizador
def a1224():
    random.seed(24)
    s = ""
    for _ in range(150):
        x, y, r = random.randint(0, 1080), random.randint(0, 1350), random.choice([1.5, 2, 3, 4])
        s += f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff" opacity="{random.uniform(.15,.7):.2f}"/>'
    larguras = [60, 130, 220, 170, 310, 400, 330, 480, 570, 480, 640, 720]
    for i, w in enumerate(larguras):
        y = 215 + i * 50
        s += f'<rect x="{540 - w/2}" y="{y}" width="{w}" height="30" rx="15" fill="url(#g)"/>'
        for k in range(int(w // 105) + 1):
            x = 540 - w / 2 + 28 + k * 105 + random.randint(-8, 8)
            cor = random.choice([CREME, AMBAR, "#fff", "#D79BFF"])
            if x < 540 + w / 2 - 14:
                s += f'<circle cx="{x}" cy="{y+15}" r="22" fill="{cor}" opacity=".28"/><circle cx="{x}" cy="{y+15}" r="9" fill="{cor}"/>'
    pts = " ".join(f"{540 + (56 if k % 2 == 0 else 24) * math.sin(k * math.pi / 5):.0f},{150 - (56 if k % 2 == 0 else 24) * math.cos(k * math.pi / 5):.0f}" for k in range(10))
    s += f'<circle cx="540" cy="150" r="100" fill="{AMBAR}" opacity=".18"/><polygon points="{pts}" fill="{CREME}"/>'
    s += f'<rect x="505" y="815" width="70" height="60" rx="10" fill="{AMBAR}"/>'
    for x, y, w, h, c, laco in [(190, 800, 130, 90, AMBAR, ROXO), (330, 835, 90, 55, "#fff", NEON), (720, 790, 150, 100, "#8E3FC4", CREME)]:
        s += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{c}"/><rect x="{x+w/2-9}" y="{y}" width="18" height="{h}" fill="{laco}"/>'
        s += f'<path d="M{x+w/2} {y}c-34-38-52-4 0 0c52-4 34-38 0 0z" fill="none" stroke="{laco}" stroke-width="8"/>'
    d = svg(f'<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="180" x2="900" y1="0" y2="0"><stop offset="0" stop-color="#5B2084"/><stop offset=".5" stop-color="#A24BFF"/><stop offset="1" stop-color="#5B2084"/></linearGradient></defs>{s}')
    d += t(0, 922, 142, '<span class="amb">Feliz</span>', extra="width:1080px;text-align:center") + t(0, 1055, 142, "Natal", extra="width:1080px;text-align:center")
    d += p(80, 1214, 920, 31, "Que não falte música por aí.", "#E7C9FF", "text-align:center")
    return "radial-gradient(circle at 50% 40%,#2B0F45,#090610 72%)", d + logo(80, 70, w=44) + rodape(y=1294)


# 28/12  tres faixas de foto
def a1228():
    s = ""
    for i, (nome, pos, rot, h) in enumerate([("8197270.jpg", "center 55%", "Ensaio", 300), ("8197227.jpg", "center 72%", "Estudo", 300), ("27677835.jpg", "center 62%", "Vídeo", 300)]):
        y = 330 + i * 310
        s += foto(0, y, 1080, h, nome, pos)
        s += caixa(0, y, 1080, h, "background:linear-gradient(90deg,rgba(20,9,31,.85),rgba(20,9,31,.1) 62%)")
        s += t(60, y + 118, 78, rot)
    s += t(60, 70, 62, "A sala parada?", TINTA) + t(60, 150, 62, '<span class="rox">Reserve por hora.</span>')
    s += p(60, 250, 800, 30, "Nos horários livres, fora das aulas.", "#5A4D66") + logo(962, 74, ROXO, 46)
    s += caixa(690, 560, 330, 130, "background:linear-gradient(120deg,#E3B26B,#CE9650);border-radius:22px 22px 22px 60px;transform:rotate(4deg);padding:28px 34px",
               '<div class="u" style="font-size:25px;color:#1A0F08;line-height:1.25">Projetos<br>menores</div>')
    return "#fff", s + rodape(ROXO, 1292)


# 30/12  relogio
def a1230():
    cx, cy, r = 540, 560, 330
    s = f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#fff" stroke="{ROXO}" stroke-width="22"/>'
    for k in range(60):
        a = k * math.pi / 30
        r1 = r - (62 if k % 5 == 0 else 38)
        s += f'<line x1="{cx+r1*math.sin(a):.1f}" y1="{cy-r1*math.cos(a):.1f}" x2="{cx+(r-24)*math.sin(a):.1f}" y2="{cy-(r-24)*math.cos(a):.1f}" stroke="{TINTA}" stroke-width="{8 if k%5==0 else 2}"/>'
    s += f'<path d="M{cx} {cy}L{cx-175} {cy}" stroke="{TINTA}" stroke-width="24" stroke-linecap="round"/><path d="M{cx} {cy}L{cx} {cy-245}" stroke="{NEON}" stroke-width="14" stroke-linecap="round"/><circle cx="{cx}" cy="{cy}" r="26" fill="{AMBAR}"/>'
    d = t(80, 78, 66, 'Que horas<span class="rox">?</span>', TINTA) + logo(940, 78, ROXO) + svg(s)
    d += t(80, 945, 118, '9h<span style="color:#B44CFF">→</span>22h', TINTA) + p(84, 1072, 500, 28, "Segunda a sexta", "#5A4D66", "font-weight:700;letter-spacing:.2em;text-transform:uppercase")
    d += caixa(80, 1138, 920, 100, f"background:{TINTA};border-radius:20px 20px 20px 56px;display:flex;align-items:center;justify-content:space-between;padding:0 46px;color:#F0C98A",
               '<span class="u" style="font-size:32px">Sáb 9h às 18h</span><span style="font-size:27px;color:#BFA9D6">Domingo fechado</span>')
    return "radial-gradient(circle at 50% 38%,#D9C2F4,#fff 70%)", d + rodape(ROXO)


# 31/12  fogos
def a1231():
    random.seed(7)
    s = ""
    def fogo(cx, cy, r, cor, n):
        o = f'<circle cx="{cx}" cy="{cy}" r="{r*.8}" fill="{cor}" opacity=".10"/>'
        for k in range(n):
            a = 2 * math.pi * k / n + random.uniform(-.05, .05)
            r2 = r * random.uniform(.78, 1.05)
            x1, y1 = cx + r * .24 * math.cos(a), cy + r * .24 * math.sin(a)
            x2, y2 = cx + r2 * math.cos(a), cy + r2 * math.sin(a) + r * .12
            o += f'<path d="M{x1:.0f} {y1:.0f}Q{cx+(x2-cx)*.7:.0f} {cy+(y2-cy)*.55:.0f} {x2:.0f} {y2:.0f}" fill="none" stroke="{cor}" stroke-width="5" stroke-linecap="round"/><circle cx="{x2:.0f}" cy="{y2+12:.0f}" r="5" fill="#fff"/>'
        return o
    for args in [(300, 330, 250, AMBAR, 28), (810, 230, 190, "#C77DFF", 24), (860, 640, 160, CREME, 20), (150, 760, 120, "#A24BFF", 16), (590, 520, 90, "#fff", 14)]:
        s += fogo(*args)
    for _ in range(120):
        s += f'<circle cx="{random.randint(0,1080)}" cy="{random.randint(0,1100)}" r="{random.choice([2,3])}" fill="{random.choice([AMBAR,"#fff",NEON])}" opacity=".7"/>'
    d = svg(s) + t(0, 830, 70, "Boas festas e", extra="width:1080px;text-align:center")
    d += t(0, 915, 240, '<span class="amb">2027</span>', extra="width:1080px;text-align:center")
    d += p(80, 1180, 920, 32, "Obrigado por estar com a gente neste começo.", "#EDE3F7", "text-align:center")
    return "linear-gradient(180deg,#05030A 0%,#170A2A 70%,#2A1040 100%)", d + logo(80, 70, w=44) + rodape()


# 04/01  mural de adesivos
def a0104():
    s = t(80, 82, 96, "Ano novo,", TINTA) + t(80, 178, 96, '<span class="rox">qual vai ser?</span>', extra="font-size:80px")
    def nota(x, y, rot, cor, tinta, texto):
        return caixa(x, y, 460, 330, f"background:{cor};transform:rotate({rot}deg);box-shadow:0 30px 40px -18px rgba(20,9,31,.45);padding:92px 40px 0;color:{tinta}",
                     f'<div class="a" style="left:150px;top:-26px;width:160px;height:56px;background:rgba(227,178,107,.55);transform:rotate({-rot*1.5}deg)"></div>'
                     f'<div style="width:46px;height:46px;border:5px solid {tinta};border-radius:10px;margin-bottom:22px"></div><div class="u" style="font-size:31px;line-height:1.2">{texto}</div>')
    s += nota(70, 360, -5, "#672A82", "#F0C98A", "Voltar para o<br>instrumento<br>parado")
    s += nota(560, 420, 4, "#F5D9A5", "#1A0F08", "Aprender<br>aquela<br>música")
    s += nota(100, 760, 3, "#E4D3F8", "#2A0F45", "Tirar a ideia<br>da gaveta")
    s += nota(550, 800, -4, "#14091F", "#fff", "Começar<br><span style='color:#F0C98A'>do zero</span>")
    s += p(80, 1180, 920, 36, "Marque uma. <b>Comece agora.</b>", TINTA, "text-align:center") + logo(940, 90, ROXO, 46)
    return "#fff", s + rodape(ROXO)


# 06/01  disco de vinil
def a0106():
    cx, cy = 1010, 640
    s = f'<circle cx="{cx}" cy="{cy}" r="540" fill="#120A1C"/>'
    for r in range(210, 540, 14):
        s += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="#fff" stroke-opacity="{.13 if r % 70 == 0 else .05}" stroke-width="2"/>'
    s += f'<path d="M{cx} {cy}L{cx-520} {cy-150}A540 540 0 0 1 {cx-430} {cy-326}Z" fill="#B44CFF" opacity=".16"/><circle cx="{cx}" cy="{cy}" r="190" fill="{ROXO}"/><circle cx="{cx}" cy="{cy}" r="18" fill="{PRETO}"/>'
    d = svg(s) + logo(870, 560, "#fff", 70) + logo(80, 80)
    d += t(80, 250, 92, "Estudar") + t(80, 352, 92, "música") + t(80, 454, 92, "é se") + t(80, 556, 130, '<span class="amb">cuidar.</span>')
    d += p(84, 800, 380, 38, "Um horário na semana que é só seu.", "#EDE3F7")
    for i, txt in enumerate(["Pausa na rotina", "Foco", "Evolução"]):
        d += caixa(80 + [0, 330, 520][i], 1100, [310, 170, 230][i], 84, f"border:2px solid {NEON};border-radius:99px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:28px;font-weight:700;background:rgba(9,6,16,.75)", txt)
    return PRETO, d + rodape()


# 07/01  folha de calendario
def a0107():
    s = t(80, 70, 56, "Pegue firme", TINTA) + t(80, 134, 56, '<span class="rox">já em janeiro.</span>') + logo(940, 82, ROXO)
    miolo = '<div class="a" style="left:0;top:0;width:920px;height:190px;background:#672A82"></div><div class="a u" style="left:56px;top:62px;font-size:70px;color:#fff">Janeiro</div><div class="a u" style="right:56px;top:76px;font-size:46px;color:#F0C98A">2027</div>'
    for i, d in enumerate("DSTQQSS"):
        miolo += f'<div class="a" style="left:{50+i*118}px;top:230px;width:110px;text-align:center;font-weight:700;font-size:26px;color:#8D7C9E">{d}</div>'
    for dia in range(1, 32):
        pos = dia + 4  # 1 de janeiro de 2027 cai numa sexta
        miolo += f'<div class="a u" style="left:{50+(pos%7)*118}px;top:{300+(pos//7)*98}px;width:110px;text-align:center;font-size:36px;font-weight:800;color:#14091F">{dia}</div>'
    miolo += '<svg class="a" style="left:0;top:0" width="920" height="900" fill="none"><path transform="translate(48 100)" d="M215 372c-48-22-110 4-104 46s92 52 124 14 4-72-62-66" stroke="#CE9650" stroke-width="9" stroke-linecap="round"/></svg>'
    miolo += '<div class="a" style="left:360px;top:802px;width:520px;font-size:33px;font-weight:700;color:#672A82;transform:rotate(-2deg)">Que tal começar no dia 11?</div>'
    s += caixa(80, 270, 920, 900, "background:#fff;border-radius:30px 30px 30px 90px;overflow:hidden;box-shadow:0 40px 70px -25px rgba(60,20,100,.55);transform:rotate(-1.2deg)", miolo)
    s += p(80, 1212, 920, 30, "Escolha o instrumento e fale com um professor.", TINTA, "text-align:center;font-weight:700")
    return "linear-gradient(160deg,#EDE2FA,#CFB4F0)", s + rodape(ROXO, 1290)


# 11/01  mapa ilustrado
def a0111():
    s = ""
    for d, w in [("M-50 420L1130 250", 54), ("M-50 760C300 700 700 900 1130 780", 74), ("M240 -50L420 1400", 44), ("M820 -50C760 400 900 800 700 1400", 54), ("M-50 1050L1130 980", 28), ("M-50 150L600 90", 22), ("M560 200L640 1150", 20)]:
        s += f'<path d="{d}" fill="none" stroke="#24113A" stroke-width="{w}"/>'
    s += f'<path d="M-50 760C300 700 700 900 1130 780" fill="none" stroke="{NEON}" stroke-width="4" stroke-dasharray="22 20"/>'
    s += f'<ellipse cx="570" cy="700" rx="120" ry="30" fill="{NEON}" opacity=".35"/><path d="M570 700C500 600 420 540 420 440a150 150 0 0 1 300 0c0 100-80 160-150 260z" fill="{AMBAR}"/><circle cx="570" cy="440" r="104" fill="{PRETO}"/>'
    d = svg(s) + logo(536, 400, "#fff", 78)
    d += t(80, 80, 120, 'Chega <span class="amb">aí.</span>', extra="font-size:104px")
    d += caixa(80, 880, 920, 350, "background:#fff;border-radius:30px 30px 30px 130px;box-shadow:0 30px 60px rgba(0,0,0,.6)",
               f'<div class="a cap" style="left:70px;top:50px;color:{ROXO}">Jardim Satélite · São José dos Campos</div><div class="a u" style="left:70px;top:108px;font-size:58px;color:{TINTA}">Av. Cassiopéia<br>118, Sala 3</div>'
               '<div class="a" style="left:120px;top:270px;font-size:28px;color:#5A4D66">O mapa está no link da bio.</div>')
    return PRETO, d + rodape()


# 13/01  NAO gigante e fluxo
def a0113():
    s = p(80, 90, 700, 40, "Aluno paga mensalidade para a Lyrics?", TINTA, "font-weight:700;line-height:1.25") + logo(940, 90, ROXO)
    s += t(60, 250, 300, '<span class="rox">Não.</span>')
    def bola(x, nome, cor, tinta):
        return caixa(x, 700, 250, 250, f"background:{cor};border-radius:50%;display:flex;align-items:center;justify-content:center;color:{tinta}", f'<span class="u" style="font-size:{30 if len(nome) < 8 else 24}px">{nome}</span>')
    s += bola(80, "Aluno", "#EFE4FA", ROXO) + bola(415, "Professor", ROXO, "#fff") + bola(750, "Sala", AMBAR, "#1A0F08")
    s += svg(f'<g fill="none" stroke="{NEON}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M250 680q125-90 250 0M478 650l24 32-40 6"/><path d="M590 970q125 90 250 0M818 1000l24-32-40-6"/></g>')
    s += p(80, 1000, 420, 30, "O aluno combina o valor das aulas com o professor.", "#5A4D66")
    s += p(600, 1090, 400, 30, "O professor reserva o horário na sala.", "#5A4D66", "text-align:right")
    return "#fff", s + rodape(ROXO)


# 14/01  SIM com ondas sonoras
def a0114():
    s = "".join(f'<circle cx="540" cy="690" r="{r}" fill="none" stroke="{NEON}" stroke-width="3" opacity="{max(.05, .75 - (r-300)/620):.2f}"/>' for r in range(300, 900, 62))
    s += f'<circle cx="540" cy="690" r="300" fill="{ROXO}"/>'
    d = svg(s) + t(0, 600, 180, '<span class="amb">Sim.</span>', extra="width:1080px;text-align:center")
    d += caixa(0, 0, 1080, 300, "background:linear-gradient(180deg,#090610 60%,transparent)")
    d += t(0, 120, 66, "A aula é", extra="width:1080px;text-align:center") + t(0, 195, 66, "presencial?", extra="width:1080px;text-align:center")
    d += caixa(0, 1080, 1080, 270, "background:linear-gradient(0deg,#090610 62%,transparent)")
    d += p(140, 1150, 800, 36, "Ao vivo, olho no olho, na sala da Lyrics. Jardim Satélite, São José dos Campos.", "#EDE3F7", "text-align:center")
    return PRETO, d + logo(80, 70, w=44) + rodape()


ARTES = {"2026-12-14": a1214, "2026-12-16": a1216, "2026-12-17": a1217, "2026-12-21": a1221, "2026-12-23": a1223,
         "2026-12-24": a1224, "2026-12-28": a1228, "2026-12-30": a1230, "2026-12-31": a1231, "2027-01-04": a0104,
         "2027-01-06": a0106, "2027-01-07": a0107, "2027-01-11": a0111, "2027-01-13": a0113, "2027-01-14": a0114}

os.makedirs(HTML, exist_ok=True)
for data in sys.argv[1:] or ARTES:
    fundo, corpo = ARTES[data]()
    arq = os.path.join(HTML, f"{data}.html")
    open(arq, "w").write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@800;900'
                         f'&family=Space+Grotesk:wght@400;500;700&display=swap" rel="stylesheet"><style>{BASE}</style></head><body><div class="art" style="background:{fundo}">{corpo}</div></body></html>')
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1080,1350",
                    "--allow-file-access-from-files", "--virtual-time-budget=15000", f"--screenshot={os.path.join(AQUI, data + '.png')}", "file://" + arq],
                   check=True, capture_output=True)
    print(data)
