# 完整工作流：从加壳APK到可读源码

## 一、整体流程

```
拿到加壳APK
    │
    ▼
[步骤1] 壳识别 ──── 判断第几代壳，什么厂商
    │
    ▼
[步骤2] 环境准备 ──── root + Magisk + Frida + Xposed
    │
    ▼
[步骤3] 反调试绕过 ──── 先把反调试绕过去
    │
    ▼
[步骤4] 选择脱壳方案 ──── 根据壳代际选工具
    │
    ▼
[步骤5] 执行脱壳 ──── dump出原始DEX和SO
    │
    ▼
[步骤6] 脱壳后修复 ──── 修复DEX/SO结构
    │
    ▼
[步骤7] Java层反编译 ──── jadx看Java代码
    │
    ▼
[步骤8] Native层分析 ──── IDA分析so文件
    │
    ▼
[步骤9] OLLVM反混淆 ──── 还原控制流平坦化
    │
    ▼
[步骤10] VMP分析（可选） ──── 分析虚拟机结构
    │
    ▼
[步骤11] 还原算法 ──── 整理出核心逻辑
```

---

## 二、详细步骤

### 步骤1：壳识别

**目标**：判断是第几代壳，什么厂商，难度多大。

**操作**：
```bash
# 1. 解包APK
unzip app.apk -d app_unpacked/

# 2. 看lib目录下的SO
ls app_unpacked/lib/arm64-v8a/

# 3. 看AndroidManifest.xml的Application类名
aapt dump xmltree app.apk AndroidManifest.xml | grep application

# 4. 看assets目录
ls app_unpacked/assets/

# 5. 判断代际
# 第一代：DEX加密落盘，简单内存dump
# 第二代：DEX不落盘，纯内存解密
# 第三代：函数抽取，按需解密
# 第四代：VMP虚拟化
```

---

### 步骤2：环境准备

**需要的环境**：
- 已root的Android手机
- Magisk + Zygisk
- LSPosed（可选）
- Frida + frida-server
- IDA Pro / Ghidra
- jadx

---

### 步骤3：反调试绕过

**如果有反调试（一调试就闪退）：**

1. 用spawn模式启动Frida：`frida -f 包名`
2. 先加载反调试绕过脚本
3. 再让App继续执行
4. 或者刷Shamiko隐藏root

---

### 步骤4：选择脱壳方案

| 壳代际 | 首选工具 | 原因 |
|---|---|---|
| 第一代壳 | FRIDA-DEXDump | 快速 |
| 第二代壳 | FART | 脱得全 |
| 第三代壳（函数抽取） | FART / FUPK3 | 主动调用，函数都能解密 |
| 第四代壳（VMP） | FART + 手动分析 | Java层脱壳，native层手动分析 |

---

### 步骤5：执行脱壳

**方案A：FART（最彻底）**
```bash
# 刷入FART Magisk模块
# 重启手机
# 打开目标App，把所有功能都点一遍
# DEX自动dump到 /sdcard/FART/
```

**方案B：FRIDA-DEXDump（快速）**
```bash
# 启动frida-server
adb shell /data/local/tmp/frida-server &

# 脱壳
python FRIDA-DEXDump/main.py -U -p com.example.app
```

**方案C：blackdex（图形化）**
```
# 打开blackdex App
# 选择目标App
# 点击开始脱壳
```

---

### 步骤6：脱壳后修复

**如果DEX损坏：**
```bash
# 用DexFix修复
python dexfix.py broken.dex fixed.dex
```

**如果类不全：**
- 说明函数抽取壳，方法体没解密
- 用FART，主动调用所有类

---

### 步骤7：Java层反编译

```bash
# 用jadx反编译
jadx -d output_java/ app_fixed.apk
```

---

### 步骤8：Native层分析

**目标**：看核心算法在哪个SO里，什么函数。

**操作**：
1. 用IDA打开关键SO
2. 找JNI导出函数（Java_开头的）
3. 看调用链，找核心算法
4. 看有没有OLLVM混淆

---

### 步骤9：OLLVM反混淆

**如果native层被OLLVM混淆了：**

1. **识别混淆类型**：控制流平坦化？指令替换？虚假控制流？
2. **用unflat还原**：IDA里打开函数，运行unflat插件
3. **手动优化**：去掉垃圾分支，还原字符串

---

### 步骤10：VMP分析（可选）

**如果是VMP壳：**

1. **找VM入口**：找JNI函数进去后的大循环
2. **分析VM上下文**：虚拟寄存器结构
3. **分析指令集**：逐个分析handler
4. **写反汇编器**：把字节码转成伪代码

---

### 步骤11：还原算法

**目标**：把混淆后的代码还原成可读的算法逻辑。

**输出**：
- 算法流程图
- 伪代码
- 关键参数和偏移

---

## 三、实战案例

### 案例1：360加固脱壳（第二代）

1. **识别**：看到libjiagu.so，确认360加固
2. **脱壳**：用FRIDA-DEXDump
3. **结果**：脱出来3个DEX，反编译正常

### 案例2：腾讯乐固脱壳（第三代，函数抽取）

1. **识别**：看到libshella.so，确认腾讯乐固
2. **脱壳**：FRIDA-DEXDump脱出来的DEX方法体是空的
3. **解决**：换FART，主动调用所有类
4. **结果**：完整脱壳

### 案例3：梆梆加固脱壳（第四代，VMP）

1. **识别**：看到libsecexe.so，确认梆梆加固
2. **Java层**：用FART脱壳成功
3. **Native层**：核心算法是VMP保护的
4. **结果**：Java层完整，native层部分还原

---

## 四、时间预估

| 任务 | 简单 | 中等 | 困难 |
|---|---|---|---|
| 壳识别 | 5分钟 | - | - |
| 反调试绕过 | 10分钟 | 30分钟 | 2小时 |
| 第二代壳脱壳 | 10分钟 | 30分钟 | - |
| 第三代壳脱壳 | - | 30分钟 | 1小时 |
| OLLVM反混淆（单函数） | - | 1小时 | 半天 |
| VMP分析 | - | - | 几天 |
| 完整还原算法 | - | 1天 | 几天 |

---

## 五、交付物检查清单

完成后检查：

- [ ] 壳识别结果（第几代，什么厂商，特征）
- [ ] 反调试绕过方案
- [ ] 脱壳后的DEX文件
- [ ] Java层反编译源码
- [ ] 核心SO分析报告
- [ ] OLLVM还原前后对比
- [ ] VMP分析报告（如果有）
- [ ] 算法还原伪代码
- [ ] 关键偏移/参数表
