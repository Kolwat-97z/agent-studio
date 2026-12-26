# 反调试与反Hook绕过

## 一、常见反调试手段及绕过方法

### 1.1 ptrace自附加

**原理**：
```c
ptrace(PTRACE_TRACEME, 0, 0, 0);
// 如果已经被ptrace了，再调用ptrace就会失败
// 这样别的调试器就attach不上了
```

**绕过方法**：
```javascript
// Hook ptrace函数
Interceptor.attach(Module.findExportByName("libc.so", "ptrace"), {
    onEnter: function(args) {
        var request = args[0].toInt32();
        if (request === 0) { // PTRACE_TRACEME
            console.log("Bypass ptrace TRACEME");
            args[0] = ptr(-1); // 改成无效请求
        }
    },
    onLeave: function(retval) {
        retval.replace(0); // 让它返回成功
    }
});
```

---

### 1.2 检查TracerPid

**原理**：
读 `/proc/self/status`，找 `TracerPid:` 那一行，如果不是0说明被调试了。

**绕过方法**：
```javascript
// Hook open，拦截/proc/self/status
Interceptor.attach(Module.findExportByName("libc.so", "open"), {
    onEnter: function(args) {
        var path = Memory.readUtf8String(args[0]);
        if (path.indexOf("/proc/self/status") >= 0) {
            this.isStatus = true;
        }
    },
    onLeave: function(retval) {
        // 如果是status文件，后面hook read来改TracerPid
    }
});

// Hook read，把TracerPid改成0
Interceptor.attach(Module.findExportByName("libc.so", "read"), {
    onEnter: function(args) {
        this.buf = args[1];
    },
    onLeave: function(retval) {
        if (this.buf) {
            var content = Memory.readUtf8String(this.buf);
            content = content.replace(/TracerPid:\s+\d+/, "TracerPid:\t0");
            Memory.writeUtf8String(this.buf, content);
        }
    }
});
```

---

### 1.3 检查ro.debuggable

**原理**：
读系统属性 `ro.debuggable`，如果是1说明是debuggable ROM。

**绕过方法**：
```javascript
// Hook __system_property_get
Interceptor.attach(Module.findExportByName("libc.so", "__system_property_get"), {
    onEnter: function(args) {
        this.name = Memory.readUtf8String(args[0]);
        this.value = args[1];
    },
    onLeave: function(retval) {
        if (this.name === "ro.debuggable") {
            Memory.writeUtf8String(this.value, "0");
        }
    }
});
```

---

### 1.4 检测Frida端口

**原理**：
尝试连接27042端口（Frida默认端口），如果能连上说明Frida在运行。

**绕过方法**：
```javascript
// Hook connect函数
Interceptor.attach(Module.findExportByName("libc.so", "connect"), {
    onEnter: function(args) {
        var sockaddr = args[1];
        var port = (sockaddr.add(2).readU8() << 8) | sockaddr.add(3).readU8();
        if (port === 27042) {
            console.log("Bypass frida port check");
            // 改成失败
            args[0] = ptr(-1);
        }
    }
});
```

---

### 1.5 检测Frida线程

**原理**：
遍历所有线程，找线程名包含 `gum-js-loop`、`gmain`、`frida` 的。

**绕过方法**：
```javascript
// Hook pthread_create，改线程名
Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
    onEnter: function(args) {
        // 或者hook prctl来改线程名
    }
});

// Hook prctl，改线程名
Interceptor.attach(Module.findExportByName("libc.so", "prctl"), {
    onEnter: function(args) {
        var option = args[0].toInt32();
        if (option === 16) { // PR_SET_NAME
            var name = Memory.readUtf8String(args[1]);
            if (name.indexOf("gum") >= 0 || name.indexOf("frida") >= 0) {
                Memory.writeUtf8String(args[1], "main"); // 改成正常的线程名
            }
        }
    }
});
```

---

### 1.6 检测Magisk/Root

**原理**：
检查有没有 `/system/bin/su`、`/sbin/magisk` 等路径。

**绕过方法**：
```javascript
// Hook access/stat函数
Interceptor.attach(Module.findExportByName("libc.so", "access"), {
    onEnter: function(args) {
        var path = Memory.readUtf8String(args[0]);
        if (path.indexOf("su") >= 0 || path.indexOf("magisk") >= 0) {
            this.bypass = true;
        }
    },
    onLeave: function(retval) {
        if (this.bypass) {
            retval.replace(-1); // 返回不存在
        }
    }
});
```

---

### 1.7 Hook检测

**原理**：
检查函数前几个字节是不是跳转指令（`B`、`LDR X16, [PC, ...]`、`BR X16`），如果是说明被hook了。

**绕过方法**：
- 用Frida的Interceptor.attach时，尽量用PLT hook，不要inline hook
- 用Frida Gum Stalker的trace模式，不修改原代码
- 用Zygisk的Hide模块隐藏hook痕迹

---

## 二、反模拟器检测绕过

### 2.1 常见模拟器检测

| 检测方法 | 原理 |
|---|---|
| 检查build.prop | 看ro.product.model是不是Android SDK、Generic等 |
| 检查CPU信息 | /proc/cpuinfo有没有goldfish、ranchu等 |
| 检查传感器 | 模拟器通常没有真实传感器 |
| 检查电池 | 模拟器电池通常是满的 |
| 检查电话状态 | 模拟器通常没有IMEI、手机号 |
| 检查GPU信息 | 模拟器GPU通常是虚拟的 |

### 2.2 绕过方法

**改build.prop**：
```
ro.product.model=Redmi K70
ro.product.brand=Redmi
ro.product.manufacturer=Xiaomi
ro.hardware=mondrian
```

**Hook Build类**：
```javascript
Java.perform(function() {
    var Build = Java.use("android.os.Build");
    Build.MODEL.value = "23013RK75C";
    Build.BRAND.value = "Redmi";
    Build.MANUFACTURER.value = "Xiaomi";
});
```

---

## 三、一键反调试绕过脚本

### 3.1 Frida一键绕过模板

```javascript
// anti-debug-bypass.js
// 一键绕过常见反调试

function bypassAntiDebug() {
    console.log("[*] Bypassing anti-debug...");
    
    // 1. 绕过ptrace
    var ptrace = Module.findExportByName("libc.so", "ptrace");
    Interceptor.attach(ptrace, {
        onEnter: function(args) {
            if (args[0].toInt32() === 0) {
                args[0] = ptr(-1);
            }
        },
        onLeave: function(retval) {
            retval.replace(0);
        }
    });
    
    // 2. 绕过TracerPid检查
    var open = Module.findExportByName("libc.so", "open");
    Interceptor.attach(open, {
        onEnter: function(args) {
            var path = Memory.readUtf8String(args[0]);
            if (path.indexOf("/proc/") >= 0 && path.indexOf("status") >= 0) {
                this.isStatus = true;
            }
        }
    });
    
    // 3. 绕过Frida端口检测
    var connect = Module.findExportByName("libc.so", "connect");
    Interceptor.attach(connect, {
        onEnter: function(args) {
            var sockaddr = args[1];
            var port = (sockaddr.add(2).readU8() << 8) | sockaddr.add(3).readU8();
            if (port === 27042) {
                args[0] = ptr(-1);
            }
        }
    });
    
    // 4. 绕过root检测
    var access = Module.findExportByName("libc.so", "access");
    Interceptor.attach(access, {
        onEnter: function(args) {
            var path = Memory.readUtf8String(args[0]);
            if (path.indexOf("su") >= 0 || path.indexOf("magisk") >= 0) {
                this.bypass = true;
            }
        },
        onLeave: function(retval) {
            if (this.bypass) {
                retval.replace(-1);
            }
        }
    });
    
    console.log("[*] Anti-debug bypassed");
}

// 执行
setImmediate(bypassAntiDebug);
```

---

## 四、Magisk Hide / Shamiko

### 4.1 Magisk Hide

Magisk自带的隐藏功能，隐藏root痕迹。

**开启方法**：
1. Magisk设置 → 开启"Zygisk"
2. 开启"Enforce DenyList"
3. 把目标App加入DenyList

### 4.2 Shamiko

更强大的隐藏模块，比Magisk Hide更彻底。

**安装方法**：
1. 刷入Shamiko Magisk模块
2. 关闭Zygisk
3. 配置DenyList

---

## 五、常见问题

### 5.1 绕过了还是闪退

**原因**：还有其他反调试手段没绕到。

**解决**：
1. 用frida-trace跟踪打开文件、系统调用
2. 看App在读什么文件、调什么系统调用
3. 针对性绕过

### 5.2 一attach就崩

**原因**：反调试检测到attach动作了。

**解决**：
1. 用spawn模式启动：`frida -f 包名`
2. 先加载绕过脚本，再让App继续执行
3. 或者用Magisk Hide隐藏Frida
