# OLLVM 反混淆详细方法

## 一、OLLVM混淆原理

### 1.1 控制流平坦化（CFF）

**原理**：把线性执行的代码变成switch-case状态机。

**混淆前**：
```c
void func() {
    A();
    B();
    C();
    D();
}
```

**混淆后**：
```c
void func() {
    int state = 0;
    while (1) {
        switch (state) {
            case 0:
                A();
                state = 1;
                break;
            case 1:
                B();
                state = 2;
                break;
            case 2:
                C();
                state = 3;
                break;
            case 3:
                D();
                state = -1;
                break;
        }
        if (state == -1) break;
    }
}
```

**识别特征**：
- 一个大的switch-case分发
- 状态变量在case之间传递
- 每个case块大小差不多

### 1.2 指令替换（Instruction Substitution）

**原理**：把简单运算换成等价的复杂运算。

**例子**：
```c
// 原始
a = b + c;

// 混淆后
a = b - (-c);
a = (b ^ c) + 2 * (b & c);
```

**识别特征**：
- 简单运算被拆成多条指令
- 运算结果等价但形式复杂

### 1.3 虚假控制流（Bogus Control Flow）

**原理**：插入永远走不到的垃圾分支。

**例子**：
```c
// 原始
A();
B();

// 混淆后
if (x * (x + 1) % 2 == 1) {
    // 永远走不到的垃圾代码
    junk1();
    junk2();
} else {
    A();
    B();
}
```

**识别特征**：
- 有永远为真/假的条件分支
- 分支里是垃圾代码
- 用不透明谓词判断

---

## 二、unflat（IDA插件，推荐）

### 2.1 安装

```bash
# 1. 下载unflat
git clone https://github.com/guheng-re/unflat.git

# 2. 复制到IDA插件目录
cp flatPlugin.py /path/to/ida/plugins/
cp -r unflat /path/to/ida/plugins/
```

### 2.2 使用

1. 用IDA打开so文件
2. 等待自动分析完成
3. 菜单 → Edit → Plugins → unflat
4. 选择要反混淆的函数
5. 等待处理完成
6. 查看反编译结果

### 2.3 支持版本
- IDA 7.7
- IDA 9.0
- IDA 9.2

---

## 三、obpo-plugin（伪代码优化）

### 3.1 原理
基于Hex-Rays微码，用数据流分析、程序切片、混合执行来重建控制流。

### 3.2 安装

```bash
git clone https://github.com/obpo-project/obpo-plugin.git
```

### 3.3 使用
1. IDA里打开so文件
2. 反编译目标函数
3. 运行obpo插件
4. 优化伪代码

---

## 四、deflat.py（angr符号执行）

### 4.1 安装

```bash
pip install angr
```

### 4.2 使用

```python
from deflat import Deflat

# 加载二进制
deflat = Deflat("libtest.so", 0x12345)

# 还原控制流
deflat.recover()

# 输出还原后的控制流图
deflat.draw_cfg("recovered.png")
```

---

## 五、手动反混淆步骤

### 5.1 识别分发逻辑

控制流平坦化的核心是分发器：

```asm
; ARM64 典型分发器
.L$dispatch:
    adrp x8, state_var
    ldr w9, [x8, #state_offset]
    adrp x8, jump_table
    add x8, x8, :lo12:jump_table
    ldr x8, [x8, x9, lsl #3]
    br x8
```

**找分发器的方法**：
1. 找函数里的 `br x8` 间接跳转
2. 看前面是不是有从内存读索引
3. 那个索引就是状态变量

### 5.2 找状态变量

状态变量通常是：
- 全局变量
- 栈上的局部变量
- 寄存器

**找法**：
1. 在分发器前找 `ldr w9, [x8, #xxx]`
2. 看这个值在哪里被写入
3. 所有写这个值的地方，就是每个case块的出口

### 5.3 重建控制流

1. 从函数入口开始
2. 跟踪状态变量的变化
3. 每个状态对应一个基本块
4. 把基本块按执行顺序连起来
5. 去掉分发器和状态变量

---

## 六、ARM64 OLLVM特征

### 6.1 常见模式

**movk指令泛滥**：
- OLLVM常用mov/movk拼32位/64位常量
- 一个常量可能用4-5条指令拼出来

**adrp+ldr/add**：
- 访问全局变量用adrp+ldr
- 状态变量存在全局里

**不透明谓词**：
- 用 `x * (x + 1) % 2 == 0` 这种永远为真的条件
- 插入垃圾分支

### 6.2 识别技巧

1. **找大的函数**：OLLVM混淆的函数通常很大
2. **找间接跳转**：`br x8` 就是分发器
3. **找switch-case**：很多case块，每个块大小差不多
4. **找movk序列**：拼常量的movk特别多

---

## 七、多层混淆处理

如果叠加了多种混淆，需要逐层还原：

1. **先去虚假控制流**：去掉永远走不到的垃圾分支
2. **再去指令替换**：把复杂运算还原成简单运算
3. **最后去控制流平坦化**：重建原始控制流
4. **解密字符串**：运行时解密的字符串还原成明文

---

## 八、Frida Stalker动态还原

### 8.1 原理
用Frida的Stalker跟踪指令执行，记录真实的执行路径，从而绕过静态混淆。

### 8.2 示例

```javascript
// 跟踪函数执行
Stalker.follow(threadId, {
    events: { call: true, ret: true, exec: false },
    onCallSummary(summary) {
        // 打印调用关系
        for (let [addr, count] of Object.entries(summary)) {
            console.log(addr, count);
        }
    }
});
```

### 8.3 优缺点
- ✅ 动态还原，不依赖静态分析
- ✅ 能看到真实执行路径
- ❌ 需要运行起来
- ❌ 覆盖率取决于你怎么操作App

---

## 九、常见问题

### 9.1 还原后还是很乱

**原因**：还有其他混淆没去掉，比如字符串加密、结构混淆等。

**解决**：逐层还原，先去控制流，再去字符串加密，再去其他。

### 9.2 工具跑崩

**原因**：函数太复杂，或者有多层混淆。

**解决**：手动分析分发逻辑，或者分小块处理。

### 9.3 ARM64支持不好

**原因**：很多工具主要支持x86。

**解决**：用FART动态trace，或者手动分析。
