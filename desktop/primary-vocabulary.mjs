import { readFileSync, writeFileSync } from 'node:fs'
import { readLibraryWorkbook, wordLimit } from '../server/src/services/vocabulary-excel.mjs'

const gradeSix = `science museum|科学博物馆
exhibition|展览
experiment|实验
invention|发明
information|信息
research|研究
discover|发现
explain|解释
compare|比较
describe|描述
discuss|讨论
prepare|准备
collect|收集
borrow|借入
return|归还
improve|改进
remember|记得
forget|忘记
understand|理解
decide|决定
diary|日记
magazine|杂志
dictionary|词典
notebook|笔记本
subject|学科
classmate|同班同学
partner|搭档
project|项目
result|结果
mistake|错误
example|例子
questionnaire|调查问卷
invitation|邀请函
calendar|日历
appointment|约定
community|社区
neighbor|邻居
volunteer|志愿者
visitor|访客
theater|剧院
bookstore|书店
post office|邮局
train station|火车站
bus stop|公共汽车站
traffic light|交通信号灯
crosswalk|人行横道
entrance|入口
exit|出口
direction|方向
across from|在……对面
between|在……之间
straight ahead|笔直向前
turn around|转身
schedule|时刻表
journey|旅行
passenger|乘客
station platform|站台
luggage|行李
passport|护照
route|路线
distance|距离
abroad|在国外
waterfall|瀑布
island|岛屿
valley|山谷
forest|森林
ocean|海洋
coast|海岸
sunrise|日出
temperature|温度
weather forecast|天气预报
thunderstorm|雷暴
environment|环境
recycle|回收利用
reuse|再次使用
protect|保护
waste|浪费
pollution|污染
energy|能源
healthy|健康的
exercise|锻炼
medicine|药
headache|头痛
toothache|牙痛
rest|休息
careful|小心的
comfortable|舒适的
different|不同的
dangerous|危险的
helpful|有帮助的
possible|可能的
important|重要的
interesting|有趣的
excited|兴奋的
worried|担心的
proud|自豪的`

export function writePrimaryVocabulary(destination) {
  const originalname = '小学.xls'
  const buffer = readFileSync(new URL('../vocabulary-templates/小学.xls', import.meta.url))
  const workbook = readLibraryWorkbook({ originalname, buffer })
  const banks = ['三年级', '四年级', '五年级', '六年级'].map(name => {
    const words = workbook.banks.find(bank => bank.name === name)?.words ??
      (name === '六年级' ? gradeSix.split('\n').map(line => {
        const [english, chinese] = line.split('|')
        return { english, chinese, part: null }
      }) : [])
    const unique = new Map()
    for (const { english, chinese, part } of words) {
      if (typeof english !== 'string' || !/[a-z]/i.test(english.normalize('NFKD')) || english.length > 255 ||
          typeof chinese !== 'string' || !chinese.trim() || chinese.length > 255 ||
          (part != null && (typeof part !== 'string' || part.length > 80))) {
        throw new Error(`「小学 · ${name}」包含无效词汇`)
      }
      unique.set(JSON.stringify([english, chinese]), { english, chinese, part: part ?? null })
    }
    if (!unique.size || unique.size > wordLimit) throw new Error(`「小学 · ${name}」的词汇数量无效`)
    return { name, words: [...unique.values()] }
  })
  writeFileSync(destination, JSON.stringify({ name: workbook.name, banks }))
}
