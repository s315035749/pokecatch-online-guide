---
title: 終盤の主力ポケモン一覧
description: 終盤の主力72匹のバトル時のフォルムと、捕獲条件を満たすために必要な24匹の役割を確認できます。
---

<script setup>
import CorePoolLinks from '../../.vitepress/theme/components/CorePoolLinks.vue'
import { data } from '../../.vitepress/theme/utils/corePools.data'
import { useCorePoolLabels } from '../../.vitepress/theme/components/corePoolLabels'
const { name, purpose } = useCorePoolLabels()
const rows = role => data.members.filter(member => member.role === role)
const forms = rows('endgame').flatMap(member => member.forms.map(form => ({ form, key: member.key })))
</script>

# 終盤の主力ポケモン一覧

[最初の8匹と追加の4匹、色違いの捕獲チーム、地下派遣を見る](./core-growth.md)。以下の表は旧版のグループ分けです。

<CorePoolLinks />

- **終盤の編成を準備する場合**は、グループ1でバトル時のフォルムを確認してください。同じ個体キーなら1匹を共用できます。編成に通常色と色違いの両方が必要なら、別々に用意します。
- **捕獲の前提条件を満たす場合**は、グループ2のうち12匹がバトルに参加し、残りの12匹は所持するか手持ちに入れるだけで済みます。通常の初クリアだけを目指す場合は、育成前に[エリートチャレンジ](./legendary-challenges.md)で今の手持ちを確認しましょう。

**v0.6.232**（ビルド `5c4243f096`）の資料です。96匹をバトル時のフォルム別にすると100行になります。実際に捕まえて育てる数は、最初の手持ち、色、編成で変わります。

::: details 最初の手持ちと数え方

- **グループ1** は[地下通路](./underground.md)の報酬重視の編成30匹から始めます。このメンバーと味を固定し、[ポロックボス](./bloc-boss.md)で39匹を追加（ペリッパー戦はサンダースのチーム）。[アメ工場](./candy-factory.md)ではジラーチ、メガニウム、ゼルネアスを加えます。工場は報酬上限を超えた階も含め、到達階と安定性でチームを選びました。
- **グループ2** は通常色のLv.100・R0・味未解放の54匹（伝説または独立フォルム50匹、一般のポケモン4匹）を所持している想定です。出場12匹と所持条件の18匹のうち6匹が重複するため、計24匹です。最初の手持ちに20匹が含まれます。追加で入手するメタモン、チョボマキ、いましめられしフーパは解放用で、色違いのマンタインはバトル用に育てます。
- **入手順の確認**　色、フォルム、図鑑登録、解放バトル、道具、ジュエル、天候、開催日を確認しましょう。後のチームに入れられるのは、入手と育成が済んだポケモンだけです。終盤の編成や地下の条件、必要な色違いを変えると、両グループの顔ぶれも変わります。
- **確認範囲**　261ステージ全てで勝利し、色違いの目標38匹もそれぞれ捕獲できた記録があります。各段階は個別に確認しました。同じセーブデータで全行程を通していないため、最小育成数や必要日数は未確定です。[個別の入手条件と出場順](https://chatgpt.com/space/page_6e8cca3eced481918e99d811df635834)

:::

## グループ1・終盤の72匹、76フォルム {#endgame}

フォルムIDで実際の出場形態を確認してください。元に戻せる通常のメガシンカは進化前の個体を共用します。別途捕まえる伝説のメガシンカやゲンシカイキは、カイオーガとゲンシカイオーガのように別々に用意します。

<table>
  <thead><tr><th>出場フォルム</th><th>フォルムID</th><th>個体キー</th><th>数え方</th></tr></thead>
  <tbody>
    <tr v-for="{ form, key } in forms" :key="form.id">
      <td>{{ name(form) }}</td><td>#{{ form.id }}</td><td>#{{ key }}</td>
      <td>{{ form.id !== key ? '通常フォルムと共用' : forms.some(row => row.key === key && row.form.id !== key) ? 'メガシンカと共用' : '別個体' }}</td>
    </tr>
  </tbody>
</table>

## グループ2・前提条件を満たす24匹

### バトル用に育てる12匹 {#battle}

最初からいる出場メンバー11匹のうち、8匹をR5に育て、3匹はR0のままにします。6匹は解放条件も兼ねるため、条件を満たすまで手元に残してください。

**色違いのマンタインもグループ2に含みます。** このチームは4,096戦で287勝し、色違いのゲンシグラードンを4回捕獲しました。再挑戦の時間を見込むか、代わりのポケモンの育成も検討してください。

<table>
  <thead><tr><th>ポケモン</th><th>個体キー</th><th>初期所持</th><th>役割</th></tr></thead>
  <tbody>
    <tr v-for="m in rows('battle')" :key="m.key">
      <td>{{ name(m.forms[0]) }}</td><td>#{{ m.key }}</td><td>{{ m.outside ? 'なし' : 'あり' }}</td><td>{{ purpose(m) }}</td>
    </tr>
  </tbody>
</table>

### 所持または同行だけでよい12匹 {#gate}

右端の条件を満たしましょう。この条件だけならランクアップや味の強化は不要です。

<table>
  <thead><tr><th>ポケモン</th><th>個体キー</th><th>初期所持</th><th>条件</th></tr></thead>
  <tbody>
    <tr v-for="m in rows('gate')" :key="m.key">
      <td>{{ name(m.forms[0]) }}</td><td>#{{ m.key }}</td><td>{{ m.outside ? 'なし' : 'あり' }}</td><td>{{ purpose(m) }}</td>
    </tr>
  </tbody>
</table>

[主力ポケモンの育成](./core-growth.md) · [伝説ゼロからの攻略](./legendary-route.md) · [育成ルート](./growth-route.md)
