# Generates the .dc.html artboards for the Larder mockups.
import textwrap

FONT = "https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap"

def head():
    return f'''<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
  <link rel="stylesheet" href="{FONT}">
  <style>
    body {{ margin: 0; background: #EFE6E0; font-family: 'Outfit', 'Avenir Next', 'Segoe UI', system-ui, sans-serif; color: #1E1B18; -webkit-font-smoothing: antialiased; }}
    a {{ color: #1E1B18; text-decoration: none; }} a:hover {{ color: #5F6B44; }}
    * {{ box-sizing: border-box; }}
  </style>
</helmet>
'''

def tail():
    return '''</x-dc>
</body>
</html>
'''

# ---------- shared pieces ----------
def phone_open():
    return '<div style="width: 390px; height: 844px; border-radius: 44px; background: linear-gradient(180deg, #F7F2EE 0%, #F1E8E3 100%); position: relative; overflow: hidden; padding: 28px 24px 0 24px; display: flex; flex-direction: column; gap: 20px;">\n'

def phone_close():
    return '</div>\n'

def icon(name, size=20, color="#1E1B18", sw=1.8):
    paths = {
        "search": '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path>',
        "back": '<path d="M15 5l-7 7 7 7"></path>',
        "arrow": '<path d="M7 17L17 7"></path><path d="M9 7h8v8"></path>',
        "external": '<path d="M14 4h6v6"></path><path d="M20 4l-9 9"></path><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"></path>',
        "link": '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"></path><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"></path>',
        "book": '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"></path><path d="M4 21a2 2 0 0 1 2-2h13"></path>',
        "calendar": '<rect x="3" y="5" width="18" height="16" rx="3"></rect><path d="M3 10h18"></path><path d="M8 3v4M16 3v4"></path>',
        "basket": '<path d="M3 10h18l-2 10H5z"></path><path d="M8 10l3-6M16 10l-3-6"></path>',
        "settings": '<circle cx="12" cy="12" r="3"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"></path>',
        "check": '<path d="M5 12l5 5L20 7"></path>',
        "plus": '<path d="M12 5v14M5 12h14"></path>',
        "minus": '<path d="M5 12h14"></path>',
        "grip": '<circle cx="9" cy="6" r="1.2"></circle><circle cx="15" cy="6" r="1.2"></circle><circle cx="9" cy="12" r="1.2"></circle><circle cx="15" cy="12" r="1.2"></circle><circle cx="9" cy="18" r="1.2"></circle><circle cx="15" cy="18" r="1.2"></circle>',
        "clock": '<circle cx="12" cy="12" r="8"></circle><path d="M12 8v4l3 2"></path>',
        "home": '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"></path>',
        "dots": '<circle cx="6" cy="12" r="1.4"></circle><circle cx="12" cy="12" r="1.4"></circle><circle cx="18" cy="12" r="1.4"></circle>',
        "moon": '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"></path>',
        "pantry": '<rect x="4" y="3" width="16" height="18" rx="2"></rect><path d="M4 9h16M4 15h16"></path>',
        "flame": '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 0-6 1-9z"></path>',
    }
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{paths[name]}</svg>'

def logo_mark():
    # original four-leaf mark, olive
    return '<svg width="26" height="26" viewBox="0 0 26 26" fill="none"><rect x="3" y="3" width="8.5" height="8.5" rx="4" fill="#8B9B6C"></rect><rect x="14.5" y="3" width="8.5" height="8.5" rx="4" fill="#E2977F"></rect><rect x="3" y="14.5" width="8.5" height="8.5" rx="4" fill="#C9CCF2"></rect><rect x="14.5" y="14.5" width="8.5" height="8.5" rx="4" fill="#F1E284"></rect></svg>'

def circle_btn(icon_name, bg="#FFFFFF"):
    return f'<div style="width: 44px; height: 44px; border-radius: 22px; background: {bg}; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 2px rgba(30,27,24,0.04);">{icon(icon_name)}</div>'

def topbar(left, right):
    return f'<div style="display: flex; justify-content: space-between; align-items: center; height: 44px;">{left}{right}</div>\n'

def eyebrow(text):
    return f'<div style="font-size: 13px; color: #8A817A; font-weight: 500; letter-spacing: 0.1px;">{text}</div>'

def heading(html):
    return f'<h1 style="margin: 0; font-size: 30px; line-height: 1.15; font-weight: 400; letter-spacing: -0.3px;">{html}</h1>'

def B(t):
    return '<strong style="font-weight: 700;">' + t + '</strong>'

def nav(active):
    items = [("book","Recipes"),("calendar","Plan"),("basket","Shop"),("settings","Settings")]
    cells = ""
    for name,label in items:
        if name == active:
            cells += f'<div style="width: 56px; height: 56px; border-radius: 20px; background: #1E1B18; display: flex; align-items: center; justify-content: center;">{icon(name, 22, "#FFFFFF")}</div>'
        else:
            cells += f'<div style="width: 56px; height: 56px; border-radius: 20px; display: flex; align-items: center; justify-content: center;">{icon(name, 22, "#1E1B18")}</div>'
    return f'''<div style="position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); background: #FFFFFF; border-radius: 30px; padding: 6px; display: flex; gap: 4px; box-shadow: 0 8px 24px rgba(30,27,24,0.10);">{cells}</div>
'''

def chip(text, active=False):
    if active:
        return f'<div style="padding: 10px 16px; border-radius: 22px; background: #1E1B18; color: #FFFFFF; font-size: 14px; font-weight: 500; white-space: nowrap;">{text}</div>'
    return f'<div style="padding: 10px 16px; border-radius: 22px; background: #FFFFFF; color: #1E1B18; font-size: 14px; font-weight: 500; white-space: nowrap;">{text}</div>'

def badge(text, bg="#FFFFFF", color="#1E1B18", border=None):
    b = f' border: 1.5px dashed {border};' if border else ''
    return f'<span style="display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 12px; background: {bg}; color: {color}; font-size: 12px; font-weight: 500;{b}">{text}</span>'

def photo(seed):
    # placeholder standing in for a real recipe photo: warm plate-on-table look
    palettes = [("#D9A066","#B4713F","#F3D9B8"), ("#B85C43","#7F3B2A","#F0C4A8"), ("#7C8F5A","#4E6035","#DCE5C4")]
    a,b,c = palettes[seed % 3]
    return f'''<svg width="64" height="64" viewBox="0 0 64 64" style="border-radius: 18px; display: block;"><defs><linearGradient id="g{seed}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{a}"></stop><stop offset="1" stop-color="{b}"></stop></linearGradient></defs><rect width="64" height="64" fill="url(#g{seed})"></rect><circle cx="34" cy="36" r="20" fill="{c}" opacity="0.95"></circle><circle cx="34" cy="36" r="13" fill="{a}"></circle><circle cx="29" cy="32" r="4" fill="{c}" opacity="0.7"></circle></svg>'''

def arrow_circle(tint):
    return f'<div style="width: 36px; height: 36px; border-radius: 18px; background: {tint}; display: flex; align-items: center; justify-content: center;">{icon("arrow", 18)}</div>'

# ---------- 1. Library ----------
def library():
    cards = [
        ("#C9CCF2", "#B4B8EA", "Grilled Chicken Tacos", "Mexican · Grill", "35 min", True, 0),
        ("#F1E284", "#E6D66A", "Weeknight Chili", "American · Soup", "50 min", False, None),
        ("#C6DED6", "#AFCFC4", "Lemon Orzo Salad", "Mediterranean · Salad", "25 min", False, 2),
        ("#F2DCD1", "#EACBBC", "Sheet Pan Salmon", "Sheet pan · Seafood", "30 min", False, 1),
        ("#B7B9E8", "#A3A6DF", "Bulgogi Bowls", "Korean · Bowl", "40 min", True, None),
        ("#E2977F", "#D5866D", "Pork Carnitas", "Mexican · Slow cooker", "6 hr", False, 0),
    ]
    grid = ""
    for i, (bg, tint, title, meta, time, edited, ph) in enumerate(cards):
        ed = badge("edited", "rgba(255,255,255,0.7)") if edited else ""
        left = photo(i) if ph is not None else '<div style="width: 64px; height: 64px;"></div>'
        grid += f'''<div style="border-radius: 24px; background: {bg}; padding: 18px 18px 16px 18px; height: 196px; display: flex; flex-direction: column; justify-content: space-between;">
  <div style="display: flex; flex-direction: column; gap: 6px; align-items: flex-start;">
    <div style="font-size: 16px; font-weight: 600; line-height: 1.2;">{title}</div>
    <div style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: rgba(30,27,24,0.7);">{meta} · {time}</div>
    {ed}
  </div>
  <div style="display: flex; justify-content: space-between; align-items: flex-end;">
    {left}
    {arrow_circle(tint)}
  </div>
</div>
'''
    return head() + phone_open() + topbar(logo_mark(), f'<div style="display: flex; gap: 8px;">{circle_btn("search")}{circle_btn("plus", "#8B9B6C").replace("#1E1B18", "#FFFFFF")}</div>') + f'''
<div style="display: flex; flex-direction: column; gap: 8px;">
  {eyebrow("Recipes · 42")}
  {heading("Something for " + B('any weeknight') + "")}
</div>
<div style="display: flex; gap: 8px; overflow: hidden; flex-shrink: 0;">
  {chip("All", True)}{chip("Mexican")}{chip("Grill")}{chip("Chicken")}{chip("Dairy-free")}{chip("Soup")}
</div>
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;">
{grid}</div>
''' + nav("book") + phone_close() + tail()

# ---------- 2. Recipe detail ----------
def detail():
    ing = [
        ("For the marinade", None),
        ("2 lb", "chicken thighs, boneless"),
        ("3 tbsp", "olive oil"),
        ("2", "limes, juiced"),
        ("2 tsp", "chili powder"),
        ("For serving", None),
        ("8", "corn tortillas"),
        ("1", "yellow onion, diced"),
        ("¼ cup", "cilantro, chopped"),
    ]
    rows = ""
    for q, n in ing:
        if n is None:
            rows += f'<div style="font-size: 12px; font-weight: 600; color: #8A817A; text-transform: uppercase; letter-spacing: 0.6px; padding-top: 6px;">{q}</div>'
        else:
            rows += f'<div style="display: flex; gap: 12px; align-items: baseline; font-size: 15px;"><div style="width: 56px; color: #5F6B44; font-weight: 600; font-variant-numeric: tabular-nums;">{q}</div><div>{n}</div></div>'
    return head() + phone_open() + topbar(circle_btn("back"), f'<div style="display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 6px 0 16px; border-radius: 22px; background: #FFFFFF; font-size: 13px; font-weight: 500;">seriouseats.com <div style="width: 32px; height: 32px; border-radius: 16px; background: #F2DCD1; display: flex; align-items: center; justify-content: center;">{icon("external", 16)}</div></div>') + f'''
<div style="display: flex; flex-direction: column; gap: 8px;">
  {eyebrow("Cooked 6 times · last Aug 30")}
  {heading("Grilled Chicken " + B('Tacos') + "")}
</div>
<div style="display: flex; gap: 6px; padding: 5px; border-radius: 26px; background: #FFFFFF; align-self: flex-start;">
  <div style="padding: 10px 18px; border-radius: 21px; font-size: 14px; font-weight: 500; color: #8A817A;">Original</div>
  <div style="padding: 10px 18px; border-radius: 21px; font-size: 14px; font-weight: 500; background: #1E1B18; color: #FFFFFF;">Our version</div>
</div>
<div style="display: flex; gap: 10px; align-items: center;">
  <div style="display: flex; align-items: center; gap: 12px; padding: 6px 6px 6px 16px; border-radius: 22px; background: #C6DED6; font-size: 14px; font-weight: 500;">
    <span>Servings</span>
    <div style="display: flex; align-items: center; gap: 10px;">
      <div style="width: 32px; height: 32px; border-radius: 16px; background: #FFFFFF; display: flex; align-items: center; justify-content: center;">{icon("minus", 16)}</div>
      <span style="font-size: 16px; font-weight: 700; width: 14px; text-align: center;">4</span>
      <div style="width: 32px; height: 32px; border-radius: 16px; background: #FFFFFF; display: flex; align-items: center; justify-content: center;">{icon("plus", 16)}</div>
    </div>
  </div>
  <div style="display: flex; align-items: center; gap: 6px; padding: 12px 16px; border-radius: 22px; background: #FFFFFF; font-size: 14px; font-weight: 500;">{icon("clock", 16)}35 min</div>
</div>
<div style="display: flex; gap: 6px; flex-wrap: wrap;">
  {badge("Mexican", "#F2DCD1")}{badge("Grill", "#F1E284")}{badge("Chicken", "#C9CCF2")}{badge("Dairy-free · auto", "transparent", "#8A817A", "#C4BBB2")}
</div>
<div style="border-radius: 24px; background: #FFFFFF; padding: 20px; display: flex; flex-direction: column; gap: 10px;">
  <div style="display: flex; justify-content: space-between; align-items: center;">
    <div style="font-size: 17px; font-weight: 600;">Ingredients</div>
    <div style="font-size: 13px; color: #8A817A;">3 changes vs original</div>
  </div>
  {rows}
</div>
<div style="display: flex; gap: 10px; padding-bottom: 100px;">
  <div style="flex-grow: 1; height: 52px; border-radius: 26px; background: #1E1B18; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 600;">Add to this week</div>
  <div style="width: 52px; height: 52px; border-radius: 26px; background: #8B9B6C; display: flex; align-items: center; justify-content: center;">{icon("flame", 22, "#FFFFFF")}</div>
</div>
''' + nav("book") + phone_close() + tail()

# ---------- 3. Plan ----------
def plan():
    def recipe_card(bg, title, sub):
        return f'''<div style="border-radius: 20px; background: {bg}; padding: 12px 14px 12px 10px; display: flex; align-items: center; gap: 8px;">
  {icon("grip", 20, "rgba(30,27,24,0.35)")}
  <div style="display: flex; flex-direction: column; gap: 3px; flex-grow: 1;">
    <div style="font-size: 15px; font-weight: 600;">{title}</div>
    <div style="font-size: 12px; color: rgba(30,27,24,0.7);">{sub}</div>
  </div>
  {icon("dots", 20, "rgba(30,27,24,0.55)")}
</div>'''
    def day(label, date, cards_html, off=None):
        if off:
            return f'''<div style="display: flex; align-items: center; gap: 12px; padding: 4px 4px 4px 0;">
  <div style="width: 44px; display: flex; flex-direction: column; align-items: center;"><div style="font-size: 12px; font-weight: 600; color: #8A817A;">{label}</div><div style="font-size: 16px; font-weight: 500; color: #8A817A;">{date}</div></div>
  <div style="flex-grow: 1; display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-radius: 20px; border: 1.5px dashed #D9CEC5; color: #8A817A; font-size: 14px;">{icon("moon", 16, "#8A817A")}{off}</div>
  <div style="width: 40px; height: 24px; border-radius: 12px; background: #E3D9D0; position: relative;"><div style="position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 9px; background: #FFFFFF;"></div></div>
</div>'''
        return f'''<div style="display: flex; align-items: flex-start; gap: 12px;">
  <div style="width: 44px; display: flex; flex-direction: column; align-items: center; padding-top: 12px;"><div style="font-size: 12px; font-weight: 600; color: #8A817A;">{label}</div><div style="font-size: 16px; font-weight: 500;">{date}</div></div>
  <div style="flex-grow: 1; display: flex; flex-direction: column; gap: 8px;">{cards_html}</div>
  <div style="width: 40px; height: 24px; border-radius: 12px; background: #8B9B6C; position: relative; margin-top: 16px;"><div style="position: absolute; right: 3px; top: 3px; width: 18px; height: 18px; border-radius: 9px; background: #FFFFFF;"></div></div>
</div>'''
    days = (
        day("SUN", "14", recipe_card("#C9CCF2", "Grilled Chicken Tacos", "4 servings · our version")) +
        day("MON", "15", recipe_card("#C6DED6", "Lemon Orzo Salad", "2 servings")) +
        day("TUE", "16", "", off="Leftovers") +
        day("WED", "17", recipe_card("#F2DCD1", "Sheet Pan Salmon", "2 servings")) +
        day("THU", "18", recipe_card("#F1E284", "Weeknight Chili", "6 servings · original")) +
        day("FRI", "19", "", off="Eating out") +
        day("SAT", "20", recipe_card("#B7B9E8", "Bulgogi Bowls", "4 servings · our version"))
    )
    return head() + phone_open() + topbar(logo_mark(), circle_btn("calendar")) + f'''
<div style="display: flex; flex-direction: column; gap: 8px;">
  {eyebrow("This week · Sep 14 – 20 · 2 nights off")}
  {heading("5 dinners " + B('planned'))}
</div>
<div style="display: flex; flex-direction: column; gap: 8px;">
{days}
</div>
<div style="display: flex; gap: 10px; padding-bottom: 100px;">
  <div style="flex-grow: 1; height: 52px; border-radius: 26px; background: #1E1B18; color: #FFFFFF; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; font-weight: 600;">{icon("basket", 18, "#FFFFFF")}Generate list</div>
</div>
''' + nav("calendar") + phone_close() + tail()

# ---------- 4. Shopping ----------
def shop():
    def row(name, qty, hint=None, checked=False, optional=False, staple=False, linked=True):
        box = (f'<div style="width: 28px; height: 28px; border-radius: 14px; background: #8B9B6C; display: flex; align-items: center; justify-content: center;">{icon("check", 16, "#FFFFFF", 2.4)}</div>'
               if checked else '<div style="width: 28px; height: 28px; border-radius: 14px; border: 2px solid rgba(30,27,24,0.18); background: #FFFFFF;"></div>')
        style = "text-decoration: line-through; color: #A59B8A;" if checked else ""
        link = icon("link", 15, "#8A817A") if linked else ""
        tags = ""
        if optional: tags += badge("optional", "transparent", "#B9541B", "#E4B79E")
        if staple: tags += f'<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: #8A817A;">{icon("pantry", 13, "#8A817A")}check pantry</span>'
        h = f'<div style="font-size: 12px; color: #8A817A;">{hint}</div>' if hint else ""
        return f'''<div style="display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 6px 0;">
  {box}
  <div style="flex-grow: 1; display: flex; flex-direction: column; gap: 2px;">
    <div style="display: flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 500; {style}">{name}{link}</div>
    <div style="display: flex; gap: 8px; align-items: center;">{h}{tags}</div>
  </div>
  <div style="font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; {style}">{qty}</div>
</div>'''
    def group(title, bg, rows_html):
        return f'''<div style="border-radius: 24px; background: {bg}; padding: 16px 18px 10px 18px; display: flex; flex-direction: column; gap: 4px;">
  <div style="font-size: 13px; font-weight: 600; color: rgba(30,27,24,0.6); text-transform: uppercase; letter-spacing: 0.6px; padding-bottom: 4px;">{title}</div>
  {rows_html}
</div>'''
    produce = row("Yellow onion", "2") + row("Cilantro", "¼ cup", optional=True) + row("Limes", "4", checked=True)
    dairy = row("Milk", "3 cups", hint="¾ quart") + row("Cheddar", "8 oz")
    pantry = row("Olive oil", "3 tbsp", staple=True)
    return head() + phone_open() + topbar(logo_mark(), circle_btn("dots")) + f'''
<div style="display: flex; flex-direction: column; gap: 8px;">
  {eyebrow("Shopping · Sep 14 – 20")}
  {heading("12 things " + B('to buy') + "")}
</div>
<div style="display: flex; gap: 8px;">
  <div style="display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 22px; background: #1E1B18; color: #FFFFFF; font-size: 14px; font-weight: 600;">Winco <span style="opacity: 0.6; font-weight: 500;">9 left</span></div>
  <div style="display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 22px; background: #FFFFFF; font-size: 14px; font-weight: 600;">Costco <span style="color: #8A817A; font-weight: 500;">3 left</span></div>
</div>
<div style="display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 6px 0 18px; border-radius: 24px; background: #F2DCD1;">
  <div style="flex-grow: 1; font-size: 14px; color: #8A817A;">Add something to Winco…</div>
  <div style="width: 36px; height: 36px; border-radius: 18px; background: #FFFFFF; display: flex; align-items: center; justify-content: center;">{icon("plus", 18)}</div>
</div>
<div style="display: flex; flex-direction: column; gap: 12px; padding-bottom: 100px;">
  {group("Produce", "#D5E6CF", produce)}
  {group("Dairy &amp; Eggs", "#F8EDC2", dairy)}
  {group("Pantry", "#ECE3D4", pantry)}
</div>
''' + nav("basket") + phone_close() + tail()

# ---------- 5. Item sources ----------
def sources():
    def src(bg, tint, title, when, qty, raw):
        return f'''<div style="border-radius: 24px; background: {bg}; padding: 18px; display: flex; flex-direction: column; gap: 12px;">
  <div style="display: flex; justify-content: space-between; align-items: flex-start;">
    <div style="display: flex; flex-direction: column; gap: 4px;">
      <div style="font-size: 17px; font-weight: 600;">{title}</div>
      <div style="font-size: 12px; color: rgba(30,27,24,0.7);">{when}</div>
    </div>
    {arrow_circle(tint)}
  </div>
  <div style="display: flex; align-items: baseline; gap: 10px; padding-top: 10px; border-top: 1px solid rgba(30,27,24,0.08);">
    <div style="font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums;">{qty}</div>
    <div style="font-size: 13px; color: rgba(30,27,24,0.7);">“{raw}”</div>
  </div>
</div>'''
    return head() + phone_open() + topbar(circle_btn("back"), circle_btn("dots")) + f'''
<div style="display: flex; flex-direction: column; gap: 8px;">
  {eyebrow("Produce · Winco")}
  {heading("Yellow onion " + B('× 2') + "")}
  <div style="font-size: 14px; color: #8A817A;">Needed by 2 recipes this week</div>
</div>
<div style="display: flex; flex-direction: column; gap: 12px;">
  {src("#C9CCF2", "#B4B8EA", "Grilled Chicken Tacos", "Sunday · our version · 4 servings", "1", "1 large yellow onion, diced")}
  {src("#F1E284", "#E6D66A", "Weeknight Chili", "Thursday · original · 6 servings", "1", "1 medium onion, chopped")}
</div>
<div style="border-radius: 24px; background: #F2DCD1; padding: 18px; display: flex; flex-direction: column; gap: 10px;">
  <div style="font-size: 13px; font-weight: 600; color: #8A817A; text-transform: uppercase; letter-spacing: 0.6px;">On this list</div>
  <div style="display: flex; gap: 8px; flex-wrap: wrap;">{chip("Produce")}{chip("Winco")}{chip("Move to Costco")}</div>
</div>
''' + nav("basket") + phone_close() + tail()

# ---------- 6. App icon ----------
def app_icon():
    return head() + '''<div style="width: 420px; height: 200px; display: flex; gap: 40px; align-items: center; padding: 10px;">
  <div style="width: 180px; height: 180px; border-radius: 42px; background: #8B9B6C; display: flex; align-items: center; justify-content: center;">
    <svg width="110" height="110" viewBox="0 0 24 24" fill="none" stroke="#F7F2EE" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8"></path><path d="M9 4v2.5c0 .6-.4 1-.9 1.3C6.9 8.5 6 9.9 6 11.5V18a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-6.5c0-1.6-.9-3-2.1-3.7-.5-.3-.9-.7-.9-1.3V4"></path><path d="M6 13.5h12"></path></svg>
  </div>
  <div style="display: flex; flex-direction: column; gap: 14px;">
    <div style="width: 48px; height: 48px; border-radius: 12px; background: #8B9B6C; display: flex; align-items: center; justify-content: center;"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#F7F2EE" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8"></path><path d="M9 4v2.5c0 .6-.4 1-.9 1.3C6.9 8.5 6 9.9 6 11.5V18a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-6.5c0-1.6-.9-3-2.1-3.7-.5-.3-.9-.7-.9-1.3V4"></path><path d="M6 13.5h12"></path></svg></div>
    <div style="font-size: 22px; font-weight: 600;">Larder</div>
    <div style="font-size: 13px; color: #8A817A;">working title · olive #8B9B6C</div>
  </div>
</div>
''' + tail()

open("Main.dc.html","w").write(library())
open("RecipeDetail.dc.html","w").write(detail())
open("Plan.dc.html","w").write(plan())
open("Shop.dc.html","w").write(shop())
open("ItemSources.dc.html","w").write(sources())
open("AppIcon.dc.html","w").write(app_icon())

import json
canvas = {
  "artboards": [
    {"file": "Main.dc.html", "title": "Recipes", "x": 0, "y": 0, "w": 390, "h": 844},
    {"file": "RecipeDetail.dc.html", "title": "Recipe detail", "x": 490, "y": 0, "w": 390, "h": 844},
    {"file": "Plan.dc.html", "title": "Plan", "x": 980, "y": 0, "w": 390, "h": 844},
    {"file": "Shop.dc.html", "title": "Shopping", "x": 1470, "y": 0, "w": 390, "h": 844},
    {"file": "ItemSources.dc.html", "title": "Item sources", "x": 1960, "y": 0, "w": 390, "h": 844},
    {"file": "AppIcon.dc.html", "title": "App icon", "x": 0, "y": 1000, "w": 420, "h": 200}
  ],
  "annotations": [
    {"id": "ref-note", "x": 0, "y": -170, "w": 520, "text": "Drafted from the Dribbble reference: blush background, pastel cards at 24px radius, Outfit type with mixed-weight headings, floating pill nav. Working title Larder. Sample recipes and quantities are illustrative."}
  ],
  "launch": {"view": "canvas"}
}
json.dump(canvas, open("canvas.json","w"), indent=2)
print("written")
