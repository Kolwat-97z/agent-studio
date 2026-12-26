---
name: android-unpack-deobfuscation
description: Android加壳识别与脱壳、OLLVM反混淆、VMP还原、反调试绕过的完整技能。覆盖四代壳（DEX加密→函数抽取→VMP→白盒加密），支持360/腾讯/爱加密/梆梆/百度/阿里/娜迦/T盾等所有主流加固；还原OLLVM/Hikari/Goron/Pluto控制流平坦化、虚假控制流、指令替换；分析VMP虚拟机保护；绕过反调试/反模拟器/反Hook。适用于：(1)识别APK加壳类型和代际，(2)选择对应脱壳方案，(3)反混淆OLLVM/Hikari处理的so文件，(4)分析VMP虚拟化保护，(5)绕过反调试反Hook，(6)脱壳后修复和反编译。
---

# Android 加壳识别与脱壳、OLLVM反混淆完整技能

## 快速开始

当需要分析加壳APK或混淆SO时，按以下流程执行：

1. **壳识别**：先判断是第几代壳，什么厂商
2. **反调试绕过**：有反调试的先绕过去
3. **选择脱壳方案**：根据壳的代际和类型选工具
4. **执行脱壳**：dump出原始DEX和SO
5. **脱壳后修复**：修复DEX/SO结构
6. **反混淆**：OLLVM/Hikari控制流还原
7. **VMP分析（可选）**：如果是VMP壳，分析虚拟机结构

---

## 一、壳的代际划分

Android加固经历了四代发展，脱壳难度逐级上升：

| 代际 | 核心技术 | 代表壳 | 脱壳难度 | 脱壳方法 |
|---|---|---|---|---|
| **第一代** | DEX整体加密，落盘加载 | 早期360、爱加密 | 低 | 内存dump即可 |
| **第二代** | DEX加密，不落盘，纯内存解密 | 360、腾讯、百度 | 中 | 内存dump + 主动调用 |
| **第三代** | 函数/指令抽取，按需解密 | 腾讯乐固、梆梆 | 高 | 主动调用所有类 |
| **第四代** | VMP指令虚拟化 | 梆梆VMP、娜迦、T盾 | 很高 | 动态trace + 手动分析 |

---

## 二、常见Android加壳识别

### 2.1 壳厂商特征速查表

| 壳厂商 | 特征SO文件 | Application入口 | 代际 | 脱壳难度 |
|---|---|---|---|---|
| **360加固** | libjiagu.so, libprotectClass.so | com.qihoo.util.* | 2-3代 | 中 |
| **腾讯乐固/御安全** | libshella*.so, libshell.so | com.tencent.StubShell.TxAppEntry | 3代 | 中高 |
| **爱加密** | libexec.so, libexecmain.so | com.ijiami.* | 2代 | 中 |
| **梆梆加固** | libsecexe.so, libsecmain.so, libDexHelper.so | com.bangcle.* | 3-4代 | 高（含VMP） |
| **百度加固** | libbaiduprotect.so | com.baidu.protect.* | 2代 | 中 |
| **阿里聚安全** | libsgmain.so, libsgsecuritybody.so | com.taobao.* | 2-3代 | 中 |
| **娜迦加固** | libchaosvmp.so, libddog.so, libfdog.so | com.nagainfo.* | 4代（VMP） | 很高 |
| **通付盾** | libegis.so | com.tongfudun.* | 2-3代 | 中 |
| **网秦** | libnqshield.so | com.netqin.* | 2代 | 中 |
| **腾讯云Aegis** | libshellcode.so | com.tencent.** | 3代 | 中高 |
| **网易易盾** | libnesec.so | com.netease.** | 3代 | 中高 |
| **T盾/VMP类** | 自定义SO，OLLVM混淆 | 自定义 | 4代 | 很高 |
| **Virbox深思数盾** | libvmprotect.so | com.senseshield.** | 4代 | 很高 |
| **AppSealing** | libappsealing.so | com.appsealing.** | 3代 | 中 |
| **LIAPP** | libliapp.so | com.liapp.** | 3-4代 | 高 |

### 2.2 识别方法

**方法1：看lib目录下的SO文件名**
```bash
unzip -l app.apk | grep lib/arm64-v8a/
```

**方法2：看AndroidManifest.xml的Application类名**
```bash
aapt dump xmltree app.apk AndroidManifest.xml | grep application
```

**方法3：看assets目录下的加密文件**
- 360：assets/jiagu/*.jar
- 爱加密：assets/ijiami.dat
- 梆梆：assets/secData.jar
- 腾讯：assets/tosversion

**方法4：字符串搜索**
```bash
strings lib/arm64-v8a/lib*.so | grep -i "jiagu\|bangcle\|ijiami\|baiduprotect"
```

---

## 三、脱壳工具大全

### 3.1 按代际分类推荐

| 壳代际 | 首选工具 | 备选工具 |
|---|---|---|
| 第一代壳 | FRIDA-DEXDump | drizzleDumper |
| 第二代壳 | FART / Youpk | FRIDA-DEXDump |
| 第三代壳（函数抽取） | FART / FUPK3 | Youpk |
| 第四代壳（VMP） | FART + 手动分析 | frida-trace + 逆向VM |

### 3.2 主流脱壳工具

| 工具 | 原理 | 支持壳代际 | 优势 |
|---|---|---|---|
| **FART** | ART源码修改，主动调用所有类 | 2-4代Java层 | 脱壳最彻底，函数抽取也能脱 |
| **Youpk** | Xposed hook ClassLoader + 主动调用 | 2-3代 | 不需要刷系统 |
| **FRIDA-DEXDump** | 内存搜索DEX魔数 | 1-2代 | 通用，快速 |
| **blackdex** | 无root脱壳 | 1-2代 | 图形化，一键脱 |
| **FUPK3** | 主动调用脱壳 | 3代 | 专门针对函数抽取壳 |
| **Dexhunter** | 内存遍历 + dump | 2代 | 经典工具 |
| **dumpDex** | Xposed模块 | 2代 | 老牌工具 |
| **FDex2** | Xposed hook ClassLoader | 2代 | 简单轻量 |
| **FunDex** | Xposed主动调用 | 3代 | 函数抽取专用 |
| **MDex** | Xposed hook | 2-3代 | 支持多DEX |
| **反射大师** | Xposed反射调用 | 3代 | 图形化 |
| **frida-unpack** | Frida动态脱壳 | 2代 | 灵活定制 |
| **CrackSo** | SO脱壳，二代壳 | native壳 | 专门脱SO壳 |

详细脱壳步骤见 [references/unpack-methods.md](references/unpack-methods.md)

---

## 四、OLLVM及衍生混淆反混淆

### 4.1 常见混淆工具/分支

| 混淆工具 | 类型 | 特点 |
|---|---|---|
| **OLLVM (obfuscator-llvm)** | 原始版本 | 控制流平坦化、指令替换、虚假控制流 |
| **Hikari / Hikari-LLVM15** | OLLVM增强版 | 更多混淆选项，支持Swift |
| **Goron** | OLLVM分支 | 支持LLVM7-10 |
| **Pluto / Polaris** | 商业级混淆 | 更强的混淆强度 |
| **Tigress** | 二进制混淆 | 多种虚拟化方案 |

### 4.2 反混淆工具大全

| 工具 | 平台 | 原理 | 支持架构 |
|---|---|---|---|
| **unflat** | IDA插件 | 识别分发逻辑，重建CFG | x86/ARM |
| **obpo-plugin** | IDA插件 | Hex-Rays微码 + 数据流分析 | x86/ARM |
| **ollvm-unflattener** | IDA插件 | CFG重建 + BFS遍历 | x86/x64 |
| **deflat.py** | angr | 符号执行 + 路径分析 | 通用 |
| **deollvm** | Unicorn | ARM64专用，模拟执行 | ARM64 |
| **threadtear** | Java | Java反混淆套件 | Java字节码 |
| **FART** | 动态 | 主动执行 + trace | Android |
| **Frida Stalker** | 动态 | 指令级追踪 | ARM/x86 |

详细反混淆方法见 [references/ollvm-deobfuscation.md](references/ollvm-deobfuscation.md)

---

## 五、VMP虚拟机保护分析

### 5.1 VMP原理

VMP把原生指令编译成自定义虚拟机字节码，运行时由解释器执行。

### 5.2 分析工具

| 工具 | 用途 |
|---|---|
| **VMPUnpacker** | IDA插件，ARM64 VMP识别 |
| **VMBridgeAnalyzer** | Ghidra脚本，自动标记VM跳转表 |
| **定制Android ROM** | 禁用反调试，方便分析 |

详细VMP分析步骤见 [references/vmp-analysis.md](references/vmp-analysis.md)

---

## 六、反调试与反Hook绕过

### 6.1 常见反调试手段

| 手段 | 原理 | 绕过方法 |
|---|---|---|
| **ptrace自附加** | 自己ptrace自己，防止别人attach | hook ptrace |
| **检查TracerPid** | 读/proc/self/status看TracerPid | hook open/read |
| **检查ro.debuggable** | 看系统属性是不是debuggable | hook __system_property_get |
| **检测Frida端口** | 看27042端口有没有开 | hook connect |
| **检测Frida线程** | 扫线程名找gum-js-loop | hook pthread_create |
| **检测Magisk** | 看有没有magisk路径 | hook access/stat |
| **Hook检测** | 检查函数前几个字节是不是跳转指令 | 隐藏Hook痕迹 |

详细绕过方法见 [references/anti-debug-bypass.md](references/anti-debug-bypass.md)

---

## 七、常见坑和解决方案

详细坑点和调试技巧见 [references/common-pitfalls.md](references/common-pitfalls.md)

---

## 八、完整工具清单

详细工具列表和安装方式见 [references/tool-list.md](references/tool-list.md)

---

## 九、完整工作流

从加壳APK到可读源码的完整8步流程见 [references/workflow.md](references/workflow.md)

---

## 十、输出交付物

完成分析后，应交付：
1. **壳识别报告**：判断是什么壳，第几代，特征是什么
2. **脱壳方案**：推荐用什么工具，怎么操作
3. **脱壳后DEX/SO**：可反编译的原始文件
4. **反混淆报告**：OLLVM还原结果，控制流图
5. **VMP分析报告**：虚拟机结构、指令集、还原结果
6. **原始算法**：还原出的核心算法逻辑
