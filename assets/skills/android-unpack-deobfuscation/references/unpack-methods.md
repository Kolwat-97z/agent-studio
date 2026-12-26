# 脱壳方法详细步骤

## 一、FRIDA-DEXDump（推荐，通用）

### 1.1 原理
在内存中搜索DEX魔数 `dex\n035`，找到后dump整个DEX。

### 1.2 使用方法

```bash
# 1. 安装frida和FRIDA-DEXDump
pip install frida-tools
git clone https://github.com/hluwa/FRIDA-DEXDump.git
cd FRIDA-DEXDump

# 2. 手机上启动frida-server（需要root）
adb push frida-server /data/local/tmp/
adb shell chmod 755 /data/local/tmp/frida-server
adb shell /data/local/tmp/frida-server &

# 3. 启动目标App，然后脱壳
python main.py -U -p com.tencent.tmgp.sgame
```

### 1.3 优缺点
- ✅ 通用，支持所有壳
- ✅ 不需要修改系统
- ❌ 对VMP类壳效果不好
- ❌ 需要root + frida-server

---

## 二、FART（最彻底）

### 2.1 原理
修改ART源码，在DEX加载时主动调用所有类的onCreate，触发所有代码解密，然后dump。

### 2.2 使用方法

```bash
# 1. 刷入FART的Magisk模块
# 下载对应Android版本的FART模块
# https://github.com/hanbinglengyue/FART

# 2. 重启手机

# 3. 启动目标App，等待脱壳完成
# FART会自动dump所有DEX到 /sdcard/FART/

# 4. 从/sdcard/FART/取出脱壳后的DEX
```

### 2.3 优缺点
- ✅ 脱壳最彻底，包括VMP
- ✅ 自动调用所有类，不漏代码
- ❌ 需要刷入Magisk模块
- ❌ 每个Android版本需要对应版本

---

## 三、blackdex（图形化，简单）

### 3.1 原理
Hook ClassLoader的loadClass方法，在DEX加载时dump。

### 3.2 使用方法

```bash
# 1. 安装blackdex App
# https://github.com/CodingGay/BlackDex/releases

# 2. 打开blackdex，选择要脱壳的App
# 3. 点击开始脱壳
# 4. 等待完成，脱壳后的APK在/sdcard/BlackDex/
```

### 3.3 优缺点
- ✅ 图形化，一键脱壳
- ✅ 不需要命令行
- ❌ 对新版本壳支持不好
- ❌ 需要root

---

## 四、Youpk（学术方案）

### 4.1 原理
Hook ClassLoader + 主动调用所有类，类似FART但用Xposed实现。

### 4.2 使用方法

```bash
# 1. 安装Xposed/LSPosed
# 2. 安装Youpk模块
# https://github.com/Youpk/Youpk

# 3. 在LSPosed里勾选目标App
# 4. 打开目标App，等待脱壳完成
# 5. DEX在/data/data/<包名>/files/
```

### 4.3 优缺点
- ✅ 不需要刷系统
- ✅ 脱壳比较彻底
- ❌ 需要Xposed框架
- ❌ 维护不活跃

---

## 五、手动脱壳（高级）

### 5.1 步骤

1. **找到DEX解密完成的时机**
   - Hook DexFile.loadDex
   - Hook ClassLoader.loadClass

2. **dump内存**
   ```bash
   # 找到目标进程PID
   ps | grep <包名>

   # dump内存
   dd if=/proc/<pid>/mem bs=4096 skip=<起始地址/4096> count=<大小/4096> of=dex.dex
   ```

3. **修复DEX头**
   - 修正DEX文件大小
   - 修正checksum和signature

### 5.2 适用场景
- 特殊壳，通用工具脱不下来
- 学习脱壳原理

---

## 六、各厂商壳的特殊处理

### 6.1 360加固

**特征**：
- libjiagu.so
- assets/jiagu/目录

**脱壳注意**：
- 360有反调试，需要先绕过
- 用FART效果最好
- 脱壳后需要修复Application类

### 6.2 腾讯乐固

**特征**：
- libshella*.so
- com.tencent.StubShell.TxAppEntry

**脱壳注意**：
- 方法体抽取，需要主动调用才能解密
- 用FART或Youpk
- 脱壳后可能需要修复方法体

### 6.3 爱加密

**特征**：
- libexec.so, libexecmain.so
- assets/ijiami.dat

**脱壳注意**：
- DEX整体加密
- 内存dump法有效
- 脱壳后结构完整

### 6.4 梆梆加固

**特征**：
- libsecexe.so, libsecmain.so
- 含VMP

**脱壳注意**：
- Java层容易脱
- native层VMP难脱
- 需要单独分析VMP

---

## 七、脱壳后修复

### 7.1 DEX修复

脱壳出来的DEX可能结构损坏，需要修复：

```bash
# 用DexFix修复
python dexfix.py broken.dex fixed.dex
```

### 7.2 重打包

脱壳后替换回APK：

```bash
# 用ApkTool重打包
apktool b app -o app_fixed.apk

# 签名
apksigner sign --ks my.keystore app_fixed.apk
```

### 7.3 反编译

```bash
# 用jadx反编译
jadx -d output/ app_fixed.apk
```
