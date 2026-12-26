# 完整工具清单

## 一、脱壳工具

### 1.1 动态脱壳（推荐）

| 工具 | 类型 | 支持Android版本 | 优势 | GitHub地址 |
|---|---|---|---|---|
| **FART** | Magisk模块 | 6.0-14 | 脱壳最彻底，函数抽取也能脱 | https://github.com/hanbinglengyue/FART |
| **Youpk** | Xposed模块 | 5.0+ | 不需要刷系统，主动调用 | https://github.com/Youpk/Youpk |
| **FRIDA-DEXDump** | Frida脚本 | 5.0+ | 通用，快速，不需要Xposed | https://github.com/hluwa/FRIDA-DEXDump |
| **blackdex** | Android App | 5.0+ | 图形化，一键脱，不需要root | https://github.com/CodingGay/BlackDex |
| **FUPK3** | Magisk模块 | 8.0+ | 专门针对函数抽取壳 | https://github.com/F8LEFT/FUPK3 |
| **Dexhunter** | Xposed模块 | 4.4+ | 经典工具，二代壳 | https://github.com/zyq8709/DexHunter |
| **dumpDex** | Xposed模块 | 5.0+ | 老牌工具，简单 | https://github.com/CvvT/dumpDex |
| **FDex2** | Xposed模块 | 4.4+ | Hook ClassLoader，轻量 | https://github.com/tefhawk/FDex2 |
| **FunDex** | Xposed模块 | 5.0+ | 函数抽取壳专用 | https://github.com/Pr3st1ge/FunDex |
| **frida-unpack** | Frida脚本 | 5.0+ | 灵活定制 | https://github.com/dstmath/frida-unpack |
| **drizzleDumper** | Native | 4.0+ | 轻量，早期壳 | https://github.com/DrizzleRisk/drizzleDumper |

### 1.2 SO脱壳

| 工具 | 用途 | GitHub地址 |
|---|---|---|
| **CrackSo** | 二代SO壳脱壳 | （看雪论坛） |
| **SOdump** | 内存dump SO | https://github.com/biqiang/SOdump |
| **FART** | 也能脱SO | （同上） |

---

## 二、OLLVM反混淆工具

### 2.1 IDA插件

| 工具 | 支持IDA版本 | 支持架构 | GitHub地址 |
|---|---|---|---|
| **unflat** | 7.7/9.0/9.2 | x86/ARM | https://github.com/guheng-re/unflat |
| **obpo-plugin** | 7.x/8.x/9.x | x86/ARM | https://github.com/obpo-project/obpo-plugin |
| **ollvm-unflattener** | 7.x/8.x/9.x | x86/x64 | https://github.com/cdong1012/ollvm-unflattener |

### 2.2 独立工具

| 工具 | 原理 | 支持架构 | GitHub地址 |
|---|---|---|---|
| **deflat.py** | angr符号执行 | 通用 | https://github.com/SnowMoe/deflat |
| **deollvm** | Unicorn模拟执行 | ARM64 | https://github.com/GeT1t/deollvm |
| **threadtear** | Java反混淆 | Java字节码 | https://github.com/GraxCode/threadtear |

### 2.3 动态分析工具

| 工具 | 用途 |
|---|---|
| **Frida Stalker** | 指令级追踪，还原执行流 |
| **FART** | 主动执行，trace代码 |
| **angr** | 符号执行，路径分析 |

---

## 三、VMP分析工具

| 工具 | 用途 | 平台 |
|---|---|---|
| **VMPUnpacker** | IDA插件，自动识别VMP | IDA |
| **VMBridgeAnalyzer** | Ghidra脚本，标记VM跳转表 | Ghidra |
| **定制Android ROM** | 禁用反调试，方便分析 | Android |
| **Frida** | 动态trace VM执行 | 通用 |
| **Unicorn** | 模拟执行VM字节码 | 通用 |

---

## 四、反调试绕过工具

| 工具 | 用途 |
|---|---|
| **HookZzModules/AntiDebugBypass** | 常用反调试绕过集合 |
| **frida-mcp-re** | 带VMP反调试绕过的Frida工具集 |
| **Magisk Hide** | Magisk自带的root隐藏 |
| **Shamiko** | 更彻底的root隐藏 |
| **Zygisk-Loader** | 隐藏Zygisk模块痕迹 |

---

## 五、逆向分析基础工具

### 5.1 静态分析

| 工具 | 用途 | 平台 |
|---|---|---|
| **IDA Pro** | 反汇编、反编译 | 商业 |
| **Ghidra** | 开源逆向分析 | 免费 |
| **Binary Ninja** | 现代逆向分析 | 商业 |
| **radare2** | 开源命令行逆向 | 免费 |

### 5.2 DEX反编译

| 工具 | 用途 |
|---|---|
| **jadx** | 最好用的DEX反编译 |
| **jeb** | 商业DEX反编译，功能更强 |
| **dex2jar** | DEX转JAR |

### 5.3 APK工具

| 工具 | 用途 |
|---|---|
| **ApkTool** | APK解包/重打包 |
| **aapt** | 查看APK信息 |
| **apksigner** | 签名APK |
| **MT管理器** | Android端APK修改 |

### 5.4 动态分析

| 工具 | 用途 |
|---|---|
| **Frida** | 动态hook，最常用 |
| **Xposed/LSPosed** | Java层hook |
| **gdbserver** | native层调试 |
| **lldb** | 现代调试器 |

---

## 六、混淆工具（了解混淆原理用）

| 工具 | 类型 | GitHub地址 |
|---|---|---|
| **OLLVM** | 原始混淆 | https://github.com/obfuscator-llvm/obfuscator |
| **Hikari** | OLLVM增强版 | https://github.com/HikariObfuscator/Hikari |
| **Goron** | OLLVM分支 | https://github.com/amimo/goron |
| **Pluto** | 商业级混淆 | https://github.com/bluesadi/Pluto |
| **ProGuard** | Java混淆 | （Android SDK自带） |
| **R8** | 新版Java混淆 | （Android SDK自带） |

---

## 七、安装指南

### 7.1 Frida

```bash
# 安装frida-tools
pip install frida-tools

# 下载frida-server
# https://github.com/frida/frida/releases
# 选择对应架构的版本，比如 frida-server-16.x.x-android-arm64

# 推送到手机
adb push frida-server /data/local/tmp/
adb shell chmod 755 /data/local/tmp/frida-server

# 运行
adb shell /data/local/tmp/frida-server &
```

### 7.2 FART

```
1. 下载对应Android版本的FART Magisk模块
2. Magisk里刷入
3. 重启手机
4. 打开目标App，操作一会儿
5. DEX自动dump到 /sdcard/FART/
```

### 7.3 IDA插件

```bash
# unflat
git clone https://github.com/guheng-re/unflat.git
cp flatPlugin.py /path/to/ida/plugins/
cp -r unflat /path/to/ida/plugins/

# obpo-plugin
git clone https://github.com/obpo-project/obpo-plugin.git
cp -r obpo-plugin /path/to/ida/plugins/
```

### 7.4 angr

```bash
pip install angr
```
