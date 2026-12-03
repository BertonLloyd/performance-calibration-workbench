import { existsSync, renameSync } from "node:fs"

const src = "dist-standalone/index.html"
const dest = "dist-standalone/年终绩效强制分布与校准工作台.html"

if (!existsSync(src)) {
  console.error("未找到单文件构建结果：" + src)
  process.exit(1)
}

renameSync(src, dest)
console.log("已生成 " + dest)
