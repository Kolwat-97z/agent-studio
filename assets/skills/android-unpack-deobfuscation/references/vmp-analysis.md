# VMP 虚拟机保护分析

## 一、VMP原理

### 1.1 什么是VMP

VMP（Virtual Machine Protection）把原始的机器指令编译成一套自定义的"虚拟机字节码"，运行时由一个解释器（VM）来逐条执行这些字节码。

### 1.2 为什么VMP难脱

- 没有固定指令集，每个VMP都不一样
- 解释器本身也被混淆了
- 指令可以是任意编码，每次编译可能都变
- 静态分析几乎不可能，必须动态分析

---

## 二、VMP基本结构

### 2.1 VM的组成

```
┌─────────────────────────────────┐
│           VM解释器               │
├─────────────────────────────────┤
│  VM入口（VM_Entry）              │
│  主循环（VM_Loop）                │
│  指令分发器（VM_Dispatcher）      │
│  指令处理函数（VM_Handler_*）    │
│  虚拟寄存器上下文（VM_Context）  │
│  虚拟指令流（VM_Bytecode）       │
└─────────────────────────────────┘
```

### 2.2 执行流程

```
原始函数调用
  │
  ▼
VM_Entry
  │ 保存现场
  │ 初始化VM上下文（虚拟寄存器、指令指针）
  │
  ▼
VM_Loop
  │
  ├─→ 从VM_Bytecode读指令
  │
  ▼
VM_Dispatcher
  │ 根据指令码跳转到对应的Handler
  │
  ├─→ VM_Handler_ADD
  ├─→ VM_Handler_SUB
  ├─→ VM_Handler_MUL
  ├─→ VM_Handler_LOAD
  ├─→ VM_Handler_STORE
  ├─→ VM_Handler_JMP
  └─→ ...
  │
  ▼
更新虚拟寄存器和指令指针
  │
  ▼
回到VM_Loop
```

---

## 三、VMP分析步骤

### 步骤1：找到VM入口

**目标**：找到被VMP保护的函数从哪里进入VM。

**方法**：
1. 找JNI导出函数（Java_开头的）
2. 进去后找大的循环 + switch-case
3. 那个循环就是VM主循环

**ARM64特征**：
```asm
; 典型VM主循环
.Lvm_loop:
    ldr w0, [x1, x2]     ; 读虚拟指令
    adrp x3, vm_handlers ; 取handler表
    add x3, x3, :lo12:vm_handlers
    ldr x3, [x3, x0, lsl #3] ; 按指令码找handler
    br x3                ; 跳转到handler
```

### 步骤2：分析VM上下文结构

**目标**：搞清楚虚拟寄存器存在哪，怎么布局。

**方法**：
1. 在VM_Entry里找保存现场的代码
2. 找一个结构体/内存块，里面存了所有虚拟寄存器
3. 这个结构体就是VM_Context

**常见布局**：
```c
struct VMContext {
    uint64_t vreg[16];    // 虚拟寄存器 v0-v15
    uint64_t vpc;         // 虚拟指令指针
    uint64_t vsp;         // 虚拟栈指针
    uint64_t vflags;      // 虚拟标志位
    // ... 其他状态
};
```

### 步骤3：分析指令集

**目标**：搞清楚VM有多少条指令，每条指令做什么。

**方法**：
1. 在分发器里找handler表
2. 逐个分析每个handler函数
3. 记录每条指令的：
   - 指令码
   - 操作数格式
   - 语义（做了什么）

**分析示例**：
```asm
VM_Handler_ADD:
    ldr x0, [x1, #0x10]  ; 取第一个操作数（虚拟寄存器v1）
    ldr x2, [x1, #0x18]  ; 取第二个操作数（虚拟寄存器v2）
    add x0, x0, x2        ; 相加
    str x0, [x1, #0x10]  ; 存回v1
    add x2, x2, #8        ; 指令指针+8（下一条指令）
    str x2, [x1, #0x08]  ; 更新vpc
    b .Lvm_loop           ; 回到主循环
```

### 步骤4：写反汇编器

**目标**：把自定义字节码反汇编成可读的伪代码。

**方法**：
1. 按分析出的指令集，写一个反汇编脚本
2. 从VM_Context里取出虚拟指令流
3. 逐条解码，输出伪代码

### 步骤5：还原算法

**目标**：把伪代码整理成原始算法逻辑。

---

## 四、常见Android VMP壳

### 4.1 梆梆VMP

**特征**：
- libsecexe.so, libsecmain.so
- Java层先脱，native层是VMP
- 主要保护核心算法函数

**分析要点**：
1. 先脱Java层壳
2. 找被保护的JNI函数
3. 进去后找VM主循环

### 4.2 娜迦VMP

**特征**：
- libchaosvmp.so
- 整个函数虚拟化
- 指令编码比较复杂

### 4.3 T盾/VMP类

**特征**：
- 自定义SO，OLLVM混淆
- 字符串加密
- 反调试强

---

## 五、动态分析方法

### 5.1 Frida Stalker trace

**方法**：用Frida Stalker跟踪VM执行，记录所有handler的调用顺序。

```javascript
// 跟踪VM主循环
var vmLoopAddr = Module.findBaseAddress("libxxx.so").add(0x12345);

Stalker.fallback(threadId, {
    transform(iterator) {
        var instruction;
        while ((instruction = iterator.next()) !== null) {
            if (instruction.address.compare(vmLoopAddr) >= 0 && 
                instruction.address.compare(vmLoopAddr.add(0x1000)) < 0) {
                console.log("VM: " + instruction.address + " " + instruction.mnemonic);
            }
            iterator.keep();
        }
    }
});
```

### 5.2 半自动化分析

**思路**：
1. 先静态分析出大部分handler
2. 动态执行验证
3. 补全没分析到的指令

---

## 六、VMP分析时间预估

| VMP复杂度 | 指令数量 | 分析时间 |
|---|---|---|
| 简单VMP | 20-30条 | 1-2天 |
| 中等VMP | 50-100条 | 3-7天 |
| 复杂VMP | 100-200条 | 1-2周 |
| 商业VMP | 200+条 | 几周-几个月 |

---

## 七、VMP分析工具

| 工具 | 用途 |
|---|---|
| IDA Pro | 静态分析VM结构 |
| Frida | 动态trace VM执行 |
| Unicorn | 模拟执行VM字节码 |
| Ghidra | 开源替代IDA |
| VMPUnpacker | IDA插件，自动识别VMP |
| VMBridgeAnalyzer | Ghidra脚本，标记VM跳转表 |
