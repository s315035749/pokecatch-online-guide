---
title: Endgame Pokémon pools
description: Check battle forms for 72 endgame members and see which 24 extra Pokémon you need to battle with or keep.
---

<script setup>
import CorePoolLinks from '../../.vitepress/theme/components/CorePoolLinks.vue'
import { data } from '../../.vitepress/theme/utils/corePools.data'
import { useCorePoolLabels } from '../../.vitepress/theme/components/corePoolLabels'
const { name, purpose } = useCorePoolLabels()
const rows = role => data.members.filter(member => member.role === role)
const forms = rows('endgame').flatMap(member => member.forms.map(form => ({ form, key: member.key })))
</script>

# Endgame Pokémon pools

[View the 8 + 4 roster, Shiny targets and Underground teams](./core-growth.md). The tables below cover the previous pools.

<CorePoolLinks />

- **Building endgame teams?** Check the battle form in Pool 1. Matching keys can share a Pokémon. Keep separate regular and Shiny copies when a team calls for both.
- **Unlocking a catch?** Of the 24 extra members in Pool 2, 12 battle and 12 only need to be kept or brought along. For a regular first clear, check your current roster against the [Elite teams](./legendary-challenges.md) before investing.

Based on **v0.6.232** (build `5c4243f096`). The 96 entries cover 100 battle forms. How many you need to catch and train depends on your starting roster, colors and teams.

::: details Starting roster and counting rules

- **Pool 1** starts with 30 members from the [Underground](./underground.md) reward plan. Keeping their flavors fixed, [Pokéblock Boss](./bloc-boss.md) adds 39 with Jolteon against Pelipper. [Candy Factory](./candy-factory.md) adds Jirachi, Meganium and Xerneas. Teams were chosen for floor reach and consistency, including floors above the reward cap.
- **Pool 2** assumes 54 regular Lv. 100 R0 Pokémon with no flavor training, including 50 legendary or distinct forms and four regular species. Six of the 12 battlers also count toward 18 ownership checks, giving 24 unique entries. The starting roster covers 20. Get Ditto, Shelmet and Hoopa Confined for unlocks and train Shiny Mantine for battle.
- **Check the order.** Verify colors, forms, Pokédex entries, unlock battles, items, gems, weather and rotations. Use a teammate only after obtaining and training it. Changing teams, Shiny requirements or the Underground plan can change both pools.
- **Scope.** Each of the 261 stages recorded a win and each of the 38 Shiny targets a catch in separate checks. The full route was never timed on one save. The counts do not establish a minimum. [Requirements and team order](https://chatgpt.com/space/page_6e8cca3eced481918e99d811df635834)

:::

## Pool 1 · 72 members in 76 forms {#endgame}

Match the form ID to the team. Reversible Mega Evolutions share a Pokémon with their base form. Legendary Megas and Primal forms caught separately have their own keys, as with Kyogre and Primal Kyogre.

<table>
  <thead><tr><th>Battle form</th><th>ID</th><th>Key</th><th>Counting rule</th></tr></thead>
  <tbody>
    <tr v-for="{ form, key } in forms" :key="form.id">
      <td>{{ name(form) }}</td><td>#{{ form.id }}</td><td>#{{ key }}</td>
      <td>{{ form.id !== key ? 'Shared with base form' : forms.some(row => row.key === key && row.form.id !== key) ? 'Shared with Mega' : 'Separate' }}</td>
    </tr>
  </tbody>
</table>

## Pool 2 · 24 prerequisites

### Train for battle · 12 members {#battle}

Of the 11 battlers already in the starting roster, raise eight to R5 and keep three at R0. Six also unlock encounters. Keep them until those checks are complete.

**Shiny Mantine is included in Pool 2.** This team won 287 battles and caught Shiny Primal Groudon 4 times in 4,096 attempts. Allow time for retries or consider training a replacement.

<table>
  <thead><tr><th>Member</th><th>Key</th><th>At start</th><th>Role</th></tr></thead>
  <tbody>
    <tr v-for="m in rows('battle')" :key="m.key">
      <td>{{ name(m.forms[0]) }}</td><td>#{{ m.key }}</td><td>{{ m.outside ? 'No' : 'Yes' }}</td><td>{{ purpose(m) }}</td>
    </tr>
  </tbody>
</table>

### Keep or bring · 12 members {#gate}

Meet the requirement in the last column. These checks alone need no ranks or flavor training.

<table>
  <thead><tr><th>Member</th><th>Key</th><th>At start</th><th>Requirement</th></tr></thead>
  <tbody>
    <tr v-for="m in rows('gate')" :key="m.key">
      <td>{{ name(m.forms[0]) }}</td><td>#{{ m.key }}</td><td>{{ m.outside ? 'No' : 'Yes' }}</td><td>{{ purpose(m) }}</td>
    </tr>
  </tbody>
</table>

[Core Training](./core-growth.md) · [Snowball Legendaries](./legendary-route.md) · [Growth Route](./growth-route.md)
