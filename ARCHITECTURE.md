# 机场贵宾休息室预约与核销系统 - 架构设计文档

## 1. 系统架构概述

### 1.1 模块拆分

系统采用模块化架构，共分为6个核心模块：

```
┌─────────────────────────────────────────────────────────┐
│                        API 层                            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │  Booking    │  │  Capacity   │  │  Verification   │  │
│  │ Controller  │  │ Controller  │  │  Controller     │  │
│  └─────────────┘  └─────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────┐
│                      服务层 (Service)                     │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │   Benefit    │  │   Capacity   │  │   Booking      │  │
│  │   Engine     │  │   Calendar   │  │   Service      │  │
│  └──────────────┘  └──────────────┘  └────────────────┘  │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │   PNR        │  │ Verification │  │   Settlement   │  │
│  │ Validation   │  │   Service    │  │   Service      │  │
│  └──────────────┘  └──────────────┘  └────────────────┘  │
└─────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────┐
│                    数据访问层 (Repository)                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │   TypeORM   │  │   Models    │  │   SQLite/PG     │  │
│  └─────────────┘  └─────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### 1.2 模块职责

| 模块 | 职责 | 核心文件 |
|------|------|----------|
| **权益规则引擎** | 多源权益校验、叠加优先级计算、权益扣减与退还 | [BenefitEngineService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/BenefitEngineService.ts) |
| **容量日历** | 时段管理、容量控制、超额销售防护、候补队列 | [CapacityCalendarService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/CapacityCalendarService.ts) |
| **预约订单** | 订单生命周期管理、PNR校验、超时释放 | [BookingService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/BookingService.ts) |
| **PNR校验** | 航司PNR校验占位、同日多段航班冲突检测 | [PNRValidationService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/PNRValidationService.ts) |
| **核销记录** | 现场核销、权益扣减、同行人/儿童规则 | [VerificationService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/VerificationService.ts) |
| **结算对账** | 分润结算、对账匹配、运营报表 | [SettlementService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/SettlementService.ts) |

---

## 2. 权益规则引擎设计

### 2.1 权益类型与优先级

系统支持6种权益类型，按以下优先级排序（数值越小优先级越高）：

| 优先级 | 权益类型 | 说明 | 优先级值 |
|--------|----------|------|----------|
| 1 | PAID (付费) | 现金/积分付费购买，优先级最高 | 1 |
| 2 | CABIN_CLASS (舱位) | 头等舱/商务舱票自带权益 | 2 |
| 2 | MEMBERSHIP (会员卡) | 航司/休息室会员 | 2 |
| 3 | AIRLINE_ALLIANCE (航空联盟) | 星空联盟/天合联盟/寰宇一家 | 3 |
| 4 | CREDIT_CARD (信用卡) | 高端信用卡权益 | 4 |
| 5 | BANK_CARD (银行卡) | 银行卡权益 | 5 |

**优先级配置**：[constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L48-L55)

```typescript
export const BENEFIT_PRIORITY: Record<BenefitType, PriorityLevel> = {
  [BenefitType.PAID]: PriorityLevel.HIGHEST,
  [BenefitType.CABIN_CLASS]: PriorityLevel.HIGH,
  [BenefitType.MEMBERSHIP]: PriorityLevel.HIGH,
  [BenefitType.AIRLINE_ALLIANCE]: PriorityLevel.MEDIUM,
  [BenefitType.CREDIT_CARD]: PriorityLevel.LOW,
  [BenefitType.BANK_CARD]: PriorityLevel.LOWEST,
};
```

### 2.2 多权益叠加规则

#### 2.2.1 叠加原则

1. **主权益选择**：自动选择用户所有可用权益中优先级最高的作为主权益
2. **可叠加标记**：每个权益规则配置 `stackable` 属性，标记是否可与其他权益叠加
3. **叠加限制**：
   - 同行人数量：最高优先级权益的同行人数 + 可叠加权益的同行人数，上限为 `MAX_COMPANIONS = 2`
   - 免费儿童：最高优先级权益的免费儿童数 + 可叠加权益的免费儿童数，上限为 3
   - 总价值：可叠加权益数量作为总权益价值

#### 2.2.2 叠加算法流程

```
┌─────────────────────────────────────────────────────────┐
│              权益叠加计算流程                             │
└─────────────────────────────────────────────────────────┘
                                  │
                                  ▼
    ┌─────────────────────────────────────────────────┐
    │  1. 查询用户所有可用权益（舱位/联盟/卡/会员）     │
    │     - 校验有效性（日期/次数限制）               │
    │     - 校验休息室准入规则                         │
    └─────────────────────────────────────────────────┘
                                  │
                                  ▼
    ┌─────────────────────────────────────────────────┐
    │  2. 按优先级排序（优先级值升序）                 │
    │     例：[舱位(2), 信用卡(4), 银行卡(5)]         │
    └─────────────────────────────────────────────────┘
                                  │
                                  ▼
    ┌─────────────────────────────────────────────────┐
    │  3. 确定主权益（排序后第一个）                   │
    │     主权益：舱位(2)，优先级最高                  │
    └─────────────────────────────────────────────────┘
                                  │
                                  ▼
    ┌─────────────────────────────────────────────────┐
    │  4. 筛选可叠加权益（stackable = true）           │
    │     - 信用卡(4): stackable=true  → 可叠加        │
    │     - 银行卡(5): stackable=false → 不可叠加       │
    └─────────────────────────────────────────────────┘
                                  │
                                  ▼
    ┌─────────────────────────────────────────────────┐
    │  5. 计算最终权益包                                │
    │     • 同行人：2 (主) + 1 (叠加) = 3 → 取上限2    │
    │     • 免费儿童：1 (主) + 1 (叠加) = 2           │
    │     • 警告：1项权益不可叠加                      │
    └─────────────────────────────────────────────────┘
```

**核心实现**：[BenefitEngineService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/BenefitEngineService.ts#L210-L280)

#### 2.2.3 叠加示例

**场景**：用户持有商务舱机票（舱位权益）+ 招行百夫长白金卡（信用卡权益）+ 浦发AE白（银行卡权益）

| 权益类型 | 优先级 | 可叠加 | 同行人 | 免费儿童 |
|----------|--------|--------|--------|----------|
| 舱位（商务舱） | 2 | true | 1 | 1 |
| 信用卡（百夫长） | 4 | true | 1 | 1 |
| 银行卡（浦发） | 5 | false | 0 | 0 |

**叠加结果**：
- 主权益：舱位（优先级最高）
- 叠加权益：信用卡（可叠加）
- 不可叠加：银行卡（标记为不可叠加，产生警告）
- 最终同行人：1 + 1 = 2（达到上限）
- 最终免费儿童：1 + 1 = 2
- 总权益价值：2

### 2.3 权益eligibility校验规则

#### 2.3.1 舱位权益 (CABIN_CLASS)

```typescript
// 校验条件
- 舱位等级 >= 规则配置（如：头等/商务舱）
- 航司匹配（可选，如仅国航CA）
- 规则有效期内
- PN​​R已验证
```

#### 2.3.2 航空联盟权益 (AIRLINE_ALLIANCE)

```typescript
// 校验条件
- 航班所属联盟匹配
- 舱位等级 >= 规则要求（通常经济舱以上）
- 规则有效期内
- PN​​R已验证
```

#### 2.3.3 信用卡权益 (CREDIT_CARD)

```typescript
// 校验条件
- 卡品牌/等级/发卡行匹配
- 权益账户剩余次数 > 0
- 当月使用次数 < 月限额
- 卡片有效期内
- 支持线下刷卡验证
```

#### 2.3.4 同行人/儿童规则

```
┌─────────────────────────────────────────────────────────┐
│              同行人/儿童规则配置                          │
└─────────────────────────────────────────────────────────┘

  主持卡人 ────┐
              │
  同行人 (最多2人)
    • 成人同行人：使用同行人权益额度
    • 儿童（<=12岁）：
      - 数量 <= 免费儿童额度 → 免费
      - 超出部分 → 收取儿童票价（通常50%）
    • 儿童（>12岁）：视同成人同行人

  配置示例：
  - 舱位权益：1成人同行人 + 1免费儿童
  - 信用卡权益：1成人同行人 + 1免费儿童
  - 叠加后：2成人同行人 + 2免费儿童
```

**常量配置**：[constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L57-L62)

---

## 3. 同日多段航班冲突处理机制

### 3.1 冲突类型与处理策略

| 冲突类型 | 触发条件 | 严重程度 | 处理策略 |
|----------|----------|----------|----------|
| **时段重叠** | 新预约时段与现有预约时段在时间上重叠 | ERROR | 禁止预约，不可覆盖 |
| **间隔过短** | 两航班间隔 < 2小时 | ERROR | 禁止分别预约，建议合并 |
| **间隔较短** | 1小时 ≤ 两航班间隔 < 2小时 | WARNING | 允许预约，但提示合并建议，可人工覆盖 |
| **PNR重复** | 同一PNR已有有效预约 | ERROR | 禁止重复预约 |

**阈值配置**：`SAME_DAY_FLIGHT_GAP_HOURS = 2`

### 3.2 冲突检测算法

```typescript
// 核心检测逻辑 - PNRValidationService.checkSameDayFlightConflicts()

1. 获取用户在该休息室、该日期的所有有效预约
2. 对每个现有预约：
   a. 检查是否为同日航班
   b. 计算两航班时间间隔（绝对值）
   c. 检查时段是否重叠
   d. 根据间隔时间判定冲突等级

3. 冲突等级判定：
   - 间隔 < 1小时 → ERROR（不可覆盖）
   - 1小时 ≤ 间隔 < 2小时 → WARNING（可覆盖）
   - 间隔 ≥ 2小时 → 无冲突

4. 时段重叠检测：
   现有预约时段 [S1, E1]，新预约时段 [S2, E2]
   重叠条件：NOT (E1 < S2 OR E2 < S1)
```

**核心实现**：[PNRValidationService.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/PNRValidationService.ts#L108-L185)

### 3.3 冲突处理流程

```
用户发起预约
    │
    ▼
┌─────────────────────┐
│  同日航班冲突检测    │
└─────────────────────┘
    │
    ├─ 无冲突 → 正常预约流程
    │
    ├─ WARNING（间隔1-2小时）
    │    ├─ 显示警告信息
    │    ├─ 提供"继续预约"和"合并预约"选项
    │    └─ 用户选择后继续
    │
    └─ ERROR（间隔<1小时 或 时段重叠）
         ├─ 显示错误原因
         ├─ 计算建议的合并时段
         ├─ 提供"查看现有预约"入口
         └─ 禁止继续预约
```

### 3.4 同日多段航班的推荐方案

当检测到同日多段航班时，系统自动计算最优休息室使用方案：

#### 方案A：合并使用（推荐）
- 最早航班起飞前 3 小时 → 最晚航班起飞前
- 合并为一个预约，按总时长计费
- 适用：中转时间较短（< 4小时）

#### 方案B：分别预约
- 第一段航班：起飞前 3 小时 → 起飞前
- 第二段航班：到达后 → 起飞前
- 适用：中转时间较长（≥ 4小时），且中间间隔可离开机场

### 3.5 冲突处理示例

**场景**：用户同日有两段航班
- CA1234：PEK → SHA，08:00 起飞
- CA5678：SHA → CAN，10:30 起飞

**检测结果**：
- 间隔时间：2.5小时
- 冲突类型：无冲突（间隔 ≥ 2小时）
- 建议：可分别预约，或合并使用（05:00 - 10:30）

---

## 4. 容量控制与超额销售防护

### 4.1 容量计算模型

```
有效容量 = 基础容量 × (1 + 超额预订阈值)

其中：
- 基础容量：休息室物理座位数（TimeSlot.totalCapacity）
- 超额预订阈值：默认 10%（可配置，范围 0-30%）
- 已预留数：已确认预约的总人数
- 可用容量 = 有效容量 - 已预留数
```

**配置参数**：
- `OVERBOOKING_THRESHOLD = 0.1`（默认10%超额预订）
- `WAITLIST_MAX_SIZE = 10`（候补队列最大长度）

### 4.2 准入决策矩阵

| 可用容量 | 优先级 | 候补状态 | 决策 |
|----------|--------|----------|------|
| ≥ 请求人数 | 任意 | - | 确认 |
| > 0 但 < 请求人数 | 1-2（高优先级） | - | 部分确认 |
| 0 | 任意 | 有空位 | 加入候补 |
| 0 | 任意 | 无空位 | 拒绝 |

**高优先级权益**：付费、舱位、会员卡（优先级 ≤ 2）

### 4.3 候补队列管理

#### 4.3.1 候补排序规则

```
排序优先级（从高到低）：
1. 权益优先级（priorityScore，高优先级在前）
2. 候补加入时间（FIFO，先到先得）
```

#### 4.3.2 候补晋升机制

```
容量释放事件（取消/超时/No-Show）
    │
    ▼
  计算可用座位数
    │
    ▼
  按优先级查询候补队列
    │
    ├─ 队首用户需求 ≤ 可用座位 → 晋升确认
    │    │
    │    └─ 通知用户，发送确认短信/APP推送
    │
    └─ 队首用户需求 > 可用座位 → 跳过，检查下一位

  候补有效期：航班起飞前 2 小时
  过期自动清理，释放候补名额
```

**晋升实现**：[CapacityCalendarService.tryPromoteWaitlist()](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/CapacityCalendarService.ts#L225-L265)

### 4.4 超时释放机制

```
预约状态流转：
PENDING（待确认）
    │
    ├─ 30分钟内完成支付/验证 → CONFIRMED
    │
    └─ 超时未操作 → EXPIRED（自动释放容量）

WAITLIST（候补中）
    │
    ├─ 晋升成功 → CONFIRMED
    │
    └─ 航班起飞前2小时未晋升 → EXPIRED

定时任务：
• 每分钟扫描超时预约
• 自动释放容量
• 触发候补晋升
```

**超时实现**：[BookingService.expireBookings()](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/services/BookingService.ts#L430-L455)

---

## 5. PNR校验占位机制

### 5.1 PNR校验流程

```
用户提交PNR + 姓名
    │
    ▼
┌─────────────────────┐
│  PNR格式校验        │  格式：6位字母数字
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  航司PNR查询接口    │  ← 实际接入航司系统
└─────────────────────┘
    │
    ├─ 有效PNR → 获取航班详情、舱位、乘客信息
    │    │
    │    ▼
    │  冲突检测（同日多段/重复预约）
    │    │
    │    ├─ 无冲突 → PNR_VERIFIED，可继续预约
    │    │
    │    └─ 有冲突 → 返回冲突详情
    │
    └─ 无效PNR → PNR_VALIDATION_FAILED，拒绝预约
```

### 5.2 占位机制

```
PNR校验通过后：
1. 创建 FlightInfo 记录，标记 isVerified = true
2. 记录校验时间和校验方式
3. 该PNR在预约完成前被"锁定"
4. 禁止其他用户使用同一PNR预约

PNR解锁条件：
• 预约完成（状态变为 CONFIRMED）
• 预约取消/超时
• 超过24小时未完成预约
```

---

## 6. 核销与权益扣减

### 6.1 核销校验清单

```
现场核销时必须校验：
┌───────────────────────────────────┐
│  □ 预约有效（CONFIRMED状态）      │
│  □ 时段未过期                     │
│  □ PNR/登机牌已核验               │
│  □ 身份证件已核验                 │
│  □ 权益卡已核验（如适用）         │
│  □ 同行人证件已核验               │
│  □ 儿童年龄符合免费政策           │
└───────────────────────────────────┘
```

### 6.2 权益扣减规则

```
核销时权益扣减计算：
扣减总数 = 主宾客(1) + 同行人数量 + 儿童数量

权益账户余额更新：
• 无限次权益（remainingUses = -1）：仅增加使用计数
• 有限次权益：remainingUses -= 扣减总数
• 月使用计数：monthlyUsage += 扣减总数
• 总使用计数：totalUsage += 扣减总数

扣减失败处理：
• 余额不足 → 拒绝核销，提示充值/升级
• 月限额用尽 → 拒绝核销，提示下月再来
```

### 6.3 核销撤销机制

```
撤销条件：
• 核销后 30 分钟内
• 用户实际未进入休息室
• 需主管授权

撤销流程：
1. 创建撤销记录，标记 verificationStatus = REVOKED
2. 权益账户余额回退
3. 容量计数回退
4. 结算记录冲正
```

---

## 7. 结算对账机制

### 7.1 分润规则

```
收入拆分（示例）：
每笔核销收入 = 用户支付金额（或权益结算价）

分润比例：
• 付费订单：
  - 平台服务费：30%
  - 休息室分成：70%

• 权益订单（信用卡/银行卡）：
  - 权益方结算价：固定金额（如￥150/人次）
  - 平台服务费：20%
  - 休息室分成：80%

• 航司权益（舱位/联盟）：
  - 航司月结：按协议价
  - 平台服务费：15%
  - 休息室分成：85%
```

### 7.2 对账流程

```
每日对账：
T+1日 02:00 自动执行

步骤：
1. 提取T日所有核销记录（Verification）
2. 提取T日所有结算记录（SettlementRecord）
3. 双向匹配：
   • 核销记录 → 结算记录（verificationId）
   • 结算记录 → 核销记录
4. 差异处理：
   • 缺失结算记录 → 创建补录
   • 金额不匹配 → 标记异常，人工介入
   • 无对应核销 → 标记为疑似重复
5. 生成对账报告，输出匹配率

对账维度：
• 按休息室
• 按权益类型
• 按航司
• 按发卡行
```

---

## 8. 数据模型关系图

```
┌────────────┐       ┌────────────┐       ┌────────────┐
│   Lounge   │1─────*│ TimeSlot   │1─────*│  Booking   │
└────────────┘       └────────────┘       └────────────┘
       │                     │                     │
       │1                     │1                    │1
       ▼                     ▼                     ▼
┌────────────┐       ┌────────────┐       ┌────────────┐
│BenefitRule │       │WaitlistEntr│       │ FlightInfo │
└────────────┘       └────────────┘       └────────────┘
       │1                                          │1
       ▼                                           ▼
┌────────────┐       ┌────────────┐       ┌────────────┐
│BenefitAccou│1─────*│ Booking    │*─────1│Companion   │
└────────────┘       └────────────┘       └────────────┘
                             │1
                             ▼
                       ┌────────────┐       ┌────────────┐
                       │Verification│1─────1│SettlementRe│
                       └────────────┘       └────────────┘
```

### 核心模型说明

| 模型 | 关键字段 | 说明 |
|------|----------|------|
| [Lounge](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/Lounge.ts) | maxCapacity, childPolicy, companionPolicy | 休息室基础信息与政策 |
| [TimeSlot](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/TimeSlot.ts) | totalCapacity, reservedCount, overbookingThreshold | 时段容量控制 |
| [BenefitRule](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/BenefitRule.ts) | benefitType, priority, stackable, maxCompanions | 权益规则配置 |
| [BenefitAccount](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/BenefitAccount.ts) | remainingUses, monthlyUsage, totalUsage | 用户权益账户 |
| [Booking](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/Booking.ts) | status, benefitType, expiresAt, waitlistPosition | 预约订单 |
| [Verification](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/Verification.ts) | status, benefitsDeducted, benefitUsage | 核销记录 |
| [SettlementRecord](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/models/SettlementRecord.ts) | amount, cost, revenue, reconciliation | 结算记录 |

---

## 9. API 接口概览

### 9.1 预约相关

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/bookings` | 创建预约 |
| DELETE | `/api/bookings/:id` | 取消预约 |
| GET | `/api/bookings/:id` | 查询预约详情 |
| GET | `/api/bookings` | 查询用户预约列表 |
| POST | `/api/eligibility` | 权益资格检查 |

### 9.2 容量日历

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/time-slots` | 创建时段 |
| GET | `/api/time-slots/:id` | 查询时段 |
| PUT | `/api/time-slots/:id` | 更新时段 |
| GET | `/api/capacity/day/:loungeId/:date` | 日容量视图 |
| GET | `/api/capacity/week/:loungeId/:startDate` | 周容量视图 |
| POST | `/api/capacity/generate` | 批量生成时段 |
| GET | `/api/capacity/overbooked` | 查询超额预订时段 |

### 9.3 PNR与冲突检测

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/pnr/validate` | PNR校验 |
| POST | `/api/pnr/check-conflicts` | 同日航班冲突检测 |

### 9.4 核销与结算

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/verify` | 预约核销 |
| POST | `/api/verify/walk-in` | 散客核销 |
| POST | `/api/verify/revoke` | 撤销核销 |
| POST | `/api/verify/companion` | 同行人核销 |
| GET | `/api/verifications` | 核销记录查询 |
| GET | `/api/verifications/summary` | 核销统计 |
| GET | `/api/settlements/summary` | 结算统计 |
| POST | `/api/settlements/reconcile` | 执行对账 |

### 9.5 运营报表

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/reports` | 生成运营报表 |
| GET | `/api/reports` | 查询报表列表 |
| GET | `/api/reports/:id` | 查询报表详情 |

---

## 10. 关键业务流程

### 10.1 预约完整流程

```
用户选择休息室和时段
    │
    ▼
┌─────────────────────┐
│  权益资格检查       │ → 无权益则显示付费选项
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  PNR校验（如有）    │ → 获取航班详情
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  同日冲突检测       │ → 有冲突则提示/阻止
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  容量检查           │
└─────────────────────┘
    ├─ 有容量 → 确认预约，锁定权益，占用容量
    │
    ├─ 无容量但可候补 → 加入候补队列
    │
    └─ 无容量无候补 → 拒绝预约
    │
    ▼
生成预约号，发送确认通知
```

### 10.2 核销完整流程

```
用户到店出示预约码
    │
    ▼
┌─────────────────────┐
│  预约查询与校验     │ → 检查状态、时段
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  证件核验           │ → PNR/身份证/登机牌
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  同行人/儿童核验    │ → 检查人数、年龄
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  权益扣减           │ → 更新权益账户余额
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  容量释放           │ → 从 reserved → checkedIn
└─────────────────────┘
    │
    ▼
┌─────────────────────┐
│  生成结算记录       │ → 按分润规则拆分
└─────────────────────┘
    │
    ▼
完成核销，打印入店凭证
```

---

## 11. 关键配置参数汇总

| 参数 | 默认值 | 说明 | 文件 |
|------|--------|------|------|
| `MAX_COMPANIONS` | 2 | 最大同行人数 | [constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L57) |
| `CHILD_AGE_LIMIT` | 12 | 免费儿童年龄上限 | [constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L58) |
| `BOOKING_TIMEOUT_MINUTES` | 30 | 预约超时时间（分钟） | [constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L59) |
| `OVERBOOKING_THRESHOLD` | 0.1 | 超额预订阈值（10%） | [constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L60) |
| `WAITLIST_MAX_SIZE` | 10 | 候补队列最大长度 | [constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L61) |
| `SAME_DAY_FLIGHT_GAP_HOURS` | 2 | 同日航班最小间隔（小时） | [constants.ts](file:///c:/Users/Administrator/Desktop/0601wangkai/wk-22-1/src/config/constants.ts#L62) |

---

## 12. 扩展性设计

### 12.1 新增权益类型

1. 在 `BenefitType` 枚举中新增类型
2. 在 `BENEFIT_PRIORITY` 中配置优先级
3. 在 `BenefitEngineService` 中新增 `checkXXXEligibility()` 方法
4. 在 `checkEligibility()` 中调用新方法

### 12.2 新增冲突检测规则

1. 在 `PNRValidationService` 中新增检测方法
2. 在 `checkSameDayFlightConflicts()` 中调用新检测
3. 新增冲突类型到 `FlightConflict` 类型定义

### 12.3 新增报表类型

1. 在 `SettlementService.generateOperationalReport()` 中新增计算逻辑
2. 新增 `reportType` 到 `GenerateReportRequest`
3. 扩展 `OperationalMetrics` 添加新指标

---

## 13. 启动说明

```bash
# 安装依赖
npm install

# 开发模式
npm run dev

# 构建
npm run build

# 启动生产服务
npm start

# 类型检查
npm run typecheck

# 代码检查
npm run lint
```

服务启动后访问：
- API 服务：`http://localhost:3000`
- 健康检查：`http://localhost:3000/health`
