# 常见坑和解决方案

## 一、脱壳相关坑

### 1.1 脱壳后DEX损坏

**症状**：脱出来的DEX用jadx反编译报错，或者结构不对。

**原因**：
- DEX是分段加载的，不是一次性解密
- 内存dump的时候截到中间状态了

**解决**：
1. 用FART（最彻底，主动调用所有类）
2. 多dump几次，找最完整的
3. 用DexFix修复DEX结构

---

### 1.2 脱出来的DEX类不全

**症状**：反编译出来很多类是空的，或者方法都不见了。

**原因**：
- 方法体抽取（腾讯乐固/360都用）
- 只有调用的时候才解密单个方法

**解决**：
1. 用FART，主动调用所有类
2. 手动操作App，把所有功能都点一遍
3. 用Youpk，主动调用所有onCreate

---

### 1.3 一调试就闪退

**症状**：frida attach上去，App直接崩了。

**原因**：壳有反调试检测。

**解决**：
1. 先绕过反调试（hook ptrace, fork等）
2. 用spawn模式启动（frida -f 包名）
3. 用magisk hide隐藏root
4. 换个壳的版本？不，先绕反调试

---

### 1.4 模拟器里运行不了

**症状**：App在模拟器里直接闪退，或者提示"不支持模拟器"。

**原因**：壳有模拟器检测。

**解决**：
1. 用真机
2. 改模拟器属性（改build.prop）
3. hook模拟器检测函数

---

## 二、OLLVM反混淆坑

### 2.1 unflat跑一半崩了

**症状**：IDA直接崩溃。

**原因**：
- 函数太大太复杂
- 有多层混淆叠加
- IDA版本不兼容

**解决**：
1. 换个IDA版本（9.0或9.2）
2. 分小块处理，别一次处理整个大函数
3. 手动分析分发器

---

### 2.2 还原后控制流还是很乱

**症状**：switch-case去掉了，但还是有很多垃圾分支。

**原因**：还有虚假控制流（BCF）没去掉。

**解决**：
1. 先去虚假控制流，再去控制流平坦化
2. 手动删永远走不到的分支
3. 用obpo-plugin优化伪代码

---

### 2.3 字符串还是加密的

**症状**：反编译出来的字符串都是乱码或者加密的。

**原因**：字符串是运行时解密的，静态分析看不到明文。

**解决**：
1. 找字符串解密函数
2. 用frida hook解密函数，打印明文
3. 手动把解密后的字符串替换回去

---

### 2.4 ARM64效果不好

**症状**：工具主要支持x86，ARM64还原不完整。

**原因**：很多反混淆工具是针对x86写的。

**解决**：
1. 用FART动态trace执行流
2. 手动分析分发逻辑
3. 用angr自己写脚本

---

## 三、VMP相关坑

### 3.1 找不到虚拟机入口

**症状**：不知道哪里是VMP解释器。

**原因**：VMP入口通常很隐蔽。

**找法**：
1. 找native函数的JNI入口
2. 进去后找大的循环 + switch-case
3. 那个循环就是VM主循环

---

### 3.2 指令集太复杂

**症状**：VM有几百条指令，分析不完。

**解决**：
1. 先分析核心指令（加、减、跳转、读写内存）
2. 不用分析所有指令，先分析你关心的函数用到的指令
3. 写半自动化脚本

---

## 四、工具安装坑

### 4.1 frida连不上

**症状**：frida-ps -U看不到设备。

**解决**：
1. 确认frida-server版本和frida-tools版本一致
2. 确认frida-server有权限（chmod 755）
3. 确认adb devices能看到设备
4. 确认frida-server在运行

---

### 4.2 IDA插件加载失败

**症状**：菜单里看不到插件。

**解决**：
1. 确认Python版本和IDA匹配
2. 确认插件文件放在正确的目录
3. 看IDA输出窗口有没有报错

---

## 五、调试技巧

### 5.1 怎么找DEX加载点

```javascript
// frida hook DexFile加载
Java.perform(function() {
    var DexFile = Java.use("dalvik.system.DexFile");
    DexFile.loadDex.overload('java.lang.String', 'java.lang.String', 'int').implementation = function() {
        console.log("loadDex: " + arguments[0]);
        return this.loadDex.apply(this, arguments);
    }
});
```

---

### 5.2 怎么找字符串解密函数

```javascript
// hook malloc，看解密出来的字符串
Interceptor.attach(Module.findExportByName("libc.so", "malloc"), {
    onEnter: function(args) {
        this.size = args[0].toInt32();
    },
    onLeave: function(retval) {
        if (this.size > 10 && this.size < 100) {
            var str = Memory.readUtf8String(retval);
            if (str && str.length > 5 && /^[ -~]+$/.test(str)) {
                console.log("malloc(" + this.size + "): " + str);
            }
        }
    }
});
```

---

### 5.3 怎么验证脱壳是否成功

1. 用jadx打开脱出来的DEX
2. 看类和方法是不是完整
3. 找几个核心方法，看能不能反编译出可读的代码
4. 如果方法体都是空的，说明脱壳不彻底，需要FART

---

## 六、常见错误信息

| 错误信息 | 原因 | 解决 |
|---|---|---|
| `dex not found` | DEX没解密，或者内存dump错了 | 多等一会儿，或者用FART |
| `bad checksum` | DEX结构损坏 | 用DexFix修复 |
| `method not found` | 方法体没解密 | 用FART主动调用 |
| `invalid magic` | dump的不是DEX | 重新找DEX魔数的位置 |
