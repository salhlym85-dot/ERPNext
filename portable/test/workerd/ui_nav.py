# Use the real, visible domain menu rather than a hidden navigation target.
DOMAIN={'sales':'commerce','pos':'commerce','purchases':'commerce','contacts':'commerce',
        'inventory':'operations','projects':'operations','rental':'operations','manufacturing':'operations',
        'accounting':'finance','payments':'finance','expenses':'finance','assets':'finance',
        'hr':'people','payroll':'people','reports':'followup','approvals':'followup','documents':'followup','settings':'admin'}
def open_rail_module(page,target,overview=False):
    if not page.locator('.rail').is_visible():
        page.locator('#menu').click()
    link=page.locator('.rail [data-view="'+target+'"]')
    if target!='home' and not link.is_visible():
        page.locator('[data-rail-domain="'+DOMAIN[target]+'"]').click()
    link.click()
    if target in ('sales','purchases') and not overview:
        page.locator('[data-stage="'+target+'"]').click()
