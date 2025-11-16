import { BaseAgent, type AgentMessage } from "./base-agent"

export interface Risk {
  id: string
  type: "timeline" | "resource" | "dependency" | "quality" | "scope"
  severity: "low" | "medium" | "high" | "critical"
  description: string
  affectedTasks: string[]
  affectedTeams: string[]
  probability: number
  impact: number
  detectedAt: Date
  mitigationStrategies: string[]
}

export interface RiskAssessment {
  overallRiskScore: number
  riskLevel: "low" | "medium" | "high" | "critical"
  activeRisks: Risk[]
  predictedDelays: Array<{
    taskId: string
    taskTitle: string
    predictedDelay: number
    confidence: number
    reasons: string[]
  }>
  recommendations: string[]
}

export class RiskDetectionAgent extends BaseAgent {
  private riskHistory: Risk[] = []
  private riskThresholds = {
    timeline: { low: 0.2, medium: 0.4, high: 0.7 },
    resource: { low: 0.8, medium: 0.9, high: 1.0 },
    dependency: { low: 2, medium: 4, high: 6 },
    quality: { low: 0.3, medium: 0.5, high: 0.8 },
  }

  constructor() {
    super("risk-detector", "Risk Detection Agent")
  }

  async process(data: any): Promise<RiskAssessment> {
    this.updateState({ status: "processing", currentTask: "Analyzing project risks" })

    try {
      // Analyze current risks using rule-based system
      const currentRisks = await this.detectCurrentRisks(data)

      // Predict future risks based on patterns
      const futureRisks = await this.predictFutureRisks(data)

      // Combine current and predicted risks
      const allRisks = [...currentRisks, ...futureRisks]

      // Calculate overall risk score
      const overallRiskScore = this.calculateOverallRiskScore(allRisks)

      // Determine risk level
      const riskLevel = this.determineRiskLevel(overallRiskScore)

      // Generate predicted delays
      const predictedDelays = this.generateDelayPredictions(data, allRisks)

      // Generate recommendations
      const recommendations = this.generateRecommendations(allRisks, data)

      const assessment: RiskAssessment = {
        overallRiskScore,
        riskLevel,
        activeRisks: allRisks,
        predictedDelays,
        recommendations,
      }

      // Store risks in history
      this.riskHistory.push(...allRisks)

      // Communicate high-priority risks
      await this.communicateHighPriorityRisks(allRisks)

      this.updateState({
        status: "active",
        confidence: 85,
        currentTask: "Monitoring for new risks",
      })

      return assessment
    } catch (error) {
      console.error("Error in risk detection process:", error)
      this.updateState({ status: "error", currentTask: "Risk detection failed" })

      // Return fallback assessment
      return this.getFallbackAssessment(data)
    }
  }

  private async detectCurrentRisks(data: any): Promise<Risk[]> {
    const risks: Risk[] = []
    const tasks = data.tasks || []
    const teams = data.teams || []
    const resources = data.resources || []

    // Timeline risks - overdue tasks
    const overdueTasks = tasks.filter((task: any) => {
      const endDate = new Date(task.endDate)
      const now = new Date()
      return endDate < now && task.status !== "completed"
    })

    if (overdueTasks.length > 0) {
      risks.push({
        id: `timeline-overdue-${Date.now()}`,
        type: "timeline",
        severity: overdueTasks.length > 3 ? "high" : overdueTasks.length > 1 ? "medium" : "low",
        description: `${overdueTasks.length} tasks are overdue`,
        affectedTasks: overdueTasks.map((t: any) => t.id),
        affectedTeams: [...new Set(overdueTasks.map((t: any) => t.teamId).filter(Boolean))],
        probability: 1.0,
        impact: overdueTasks.length * 0.2,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Prioritize overdue tasks immediately",
          "Reallocate resources to critical tasks",
          "Extend project timeline if necessary",
          "Conduct daily standup meetings for overdue items",
        ],
      })
    }

    // Resource risks - overloaded teams
    const teamWorkloads = new Map<string, number>()
    tasks.forEach((task: any) => {
      if (task.teamId && task.status !== "completed") {
        const current = teamWorkloads.get(task.teamId) || 0
        teamWorkloads.set(task.teamId, current + (task.estimatedHours || 0))
      }
    })

    const overloadedTeams = Array.from(teamWorkloads.entries()).filter(([teamId, workload]) => {
      const team = teams.find((t: any) => t.id === teamId)
      const capacity = team?.capacity || 40 * (team?.members?.length || 1)
      return workload > capacity * 1.2 // 20% over capacity
    })

    if (overloadedTeams.length > 0) {
      risks.push({
        id: `resource-overload-${Date.now()}`,
        type: "resource",
        severity: overloadedTeams.length > 2 ? "high" : "medium",
        description: `${overloadedTeams.length} teams are overloaded`,
        affectedTasks: tasks
          .filter((t: any) => overloadedTeams.some(([teamId]) => t.teamId === teamId))
          .map((t: any) => t.id),
        affectedTeams: overloadedTeams.map(([teamId]) => teamId),
        probability: 0.8,
        impact: overloadedTeams.length * 0.3,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Redistribute workload across teams",
          "Hire additional team members",
          "Reduce scope of non-critical tasks",
          "Implement overtime policies carefully",
        ],
      })
    }

    // Dependency risks - blocked tasks
    const blockedTasks = tasks.filter((task: any) => task.status === "blocked")
    if (blockedTasks.length > 0) {
      risks.push({
        id: `dependency-blocked-${Date.now()}`,
        type: "dependency",
        severity: blockedTasks.length > 2 ? "high" : "medium",
        description: `${blockedTasks.length} tasks are blocked`,
        affectedTasks: blockedTasks.map((t: any) => t.id),
        affectedTeams: [...new Set(blockedTasks.map((t: any) => t.teamId).filter(Boolean))],
        probability: 0.9,
        impact: blockedTasks.length * 0.25,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Identify and resolve blocking dependencies",
          "Create alternative task paths",
          "Escalate to project manager",
          "Implement daily blocker review meetings",
        ],
      })
    }

    // Quality risks - complex tasks with high risk
    const complexTasks = tasks.filter((task: any) => (task.estimatedHours || 0) > 40 && task.status !== "completed")

    if (complexTasks.length > 0) {
      risks.push({
        id: `quality-complex-${Date.now()}`,
        type: "quality",
        severity: complexTasks.length > 3 ? "high" : "medium",
        description: `${complexTasks.length} complex tasks may impact quality`,
        affectedTasks: complexTasks.map((t: any) => t.id),
        affectedTeams: [...new Set(complexTasks.map((t: any) => t.teamId).filter(Boolean))],
        probability: 0.6,
        impact: complexTasks.length * 0.2,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Break down complex tasks into smaller chunks",
          "Assign senior team members to complex tasks",
          "Implement code review processes",
          "Add buffer time for complex deliverables",
        ],
      })
    }

    return risks
  }

  private async predictFutureRisks(data: any): Promise<Risk[]> {
    const risks: Risk[] = []
    const tasks = data.tasks || []
    const project = data.project || {}

    // Predict timeline risks based on current progress
    const inProgressTasks = tasks.filter((task: any) => task.status === "in-progress")
    const slowProgressTasks = inProgressTasks.filter((task: any) => {
      const startDate = new Date(task.startDate)
      const endDate = new Date(task.endDate)
      const now = new Date()

      const totalDuration = endDate.getTime() - startDate.getTime()
      const elapsed = now.getTime() - startDate.getTime()
      const expectedProgress = Math.min(100, (elapsed / totalDuration) * 100)

      return (task.progress || 0) < expectedProgress * 0.8 // 20% behind expected
    })

    if (slowProgressTasks.length > 0) {
      risks.push({
        id: `timeline-prediction-${Date.now()}`,
        type: "timeline",
        severity: slowProgressTasks.length > 2 ? "high" : "medium",
        description: `${slowProgressTasks.length} tasks are behind schedule and may cause delays`,
        affectedTasks: slowProgressTasks.map((t: any) => t.id),
        affectedTeams: [...new Set(slowProgressTasks.map((t: any) => t.teamId).filter(Boolean))],
        probability: 0.7,
        impact: slowProgressTasks.length * 0.3,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Accelerate slow-moving tasks",
          "Add resources to critical path items",
          "Adjust project timeline expectations",
          "Implement daily progress tracking",
        ],
      })
    }

    // Predict resource risks based on upcoming task load
    const upcomingTasks = tasks.filter((task: any) => {
      const startDate = new Date(task.startDate)
      const now = new Date()
      const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
      return startDate > now && startDate <= weekFromNow && task.status === "pending"
    })

    if (upcomingTasks.length > tasks.length * 0.3) {
      // More than 30% of tasks starting soon
      risks.push({
        id: `resource-prediction-${Date.now()}`,
        type: "resource",
        severity: "medium",
        description: `High task volume starting soon may strain resources`,
        affectedTasks: upcomingTasks.map((t: any) => t.id),
        affectedTeams: [...new Set(upcomingTasks.map((t: any) => t.teamId).filter(Boolean))],
        probability: 0.6,
        impact: 0.4,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Stagger task start dates",
          "Prepare additional resources",
          "Review task priorities",
          "Consider parallel execution strategies",
        ],
      })
    }

    // Predict scope risks based on task addition rate
    const recentTasks = tasks.filter((task: any) => {
      const createdDate = new Date(task.createdAt || task.startDate)
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      return createdDate > weekAgo
    })

    if (recentTasks.length > tasks.length * 0.2) {
      // More than 20% of tasks added recently
      risks.push({
        id: `scope-prediction-${Date.now()}`,
        type: "scope",
        severity: "medium",
        description: `Rapid task addition indicates potential scope creep`,
        affectedTasks: recentTasks.map((t: any) => t.id),
        affectedTeams: [],
        probability: 0.5,
        impact: 0.3,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Review and approve all new task additions",
          "Implement change control process",
          "Assess impact on timeline and budget",
          "Communicate scope changes to stakeholders",
        ],
      })
    }

    return risks
  }

  private calculateOverallRiskScore(risks: Risk[]): number {
    if (risks.length === 0) return 0

    const weightedScore = risks.reduce((total, risk) => {
      const severityWeight = {
        low: 1,
        medium: 2,
        high: 3,
        critical: 4,
      }[risk.severity]

      return total + risk.probability * risk.impact * severityWeight
    }, 0)

    // Normalize to 0-100 scale
    const maxPossibleScore = risks.length * 4 * 1.0 * 1.0 // max severity * max probability * max impact
    return Math.min(100, Math.round((weightedScore / maxPossibleScore) * 100))
  }

  private determineRiskLevel(score: number): "low" | "medium" | "high" | "critical" {
    if (score >= 80) return "critical"
    if (score >= 60) return "high"
    if (score >= 30) return "medium"
    return "low"
  }

  private generateDelayPredictions(data: any, risks: Risk[]) {
    const predictions = []
    const tasks = data.tasks || []

    // Find tasks affected by timeline risks
    const timelineRisks = risks.filter((r) => r.type === "timeline")

    for (const risk of timelineRisks) {
      for (const taskId of risk.affectedTasks) {
        const task = tasks.find((t: any) => t.id === taskId)
        if (task) {
          const delayDays = Math.ceil(risk.impact * 10) // Convert impact to days
          predictions.push({
            taskId: task.id,
            taskTitle: task.title,
            predictedDelay: delayDays,
            confidence: Math.round(risk.probability * 100),
            reasons: [risk.description, ...risk.mitigationStrategies.slice(0, 2)],
          })
        }
      }
    }

    return predictions.slice(0, 10) // Limit to top 10 predictions
  }

  private generateRecommendations(risks: Risk[], data: any): string[] {
    const recommendations = new Set<string>()

    // Add general recommendations based on risk types
    const riskTypes = [...new Set(risks.map((r) => r.type))]

    if (riskTypes.includes("timeline")) {
      recommendations.add("Implement daily progress tracking and reporting")
      recommendations.add("Review and adjust project timeline regularly")
    }

    if (riskTypes.includes("resource")) {
      recommendations.add("Monitor team workload and capacity closely")
      recommendations.add("Consider resource reallocation or additional hiring")
    }

    if (riskTypes.includes("dependency")) {
      recommendations.add("Establish clear dependency management process")
      recommendations.add("Create contingency plans for critical dependencies")
    }

    if (riskTypes.includes("quality")) {
      recommendations.add("Implement code review and quality assurance processes")
      recommendations.add("Allocate additional time for complex tasks")
    }

    if (riskTypes.includes("scope")) {
      recommendations.add("Implement formal change control process")
      recommendations.add("Regular stakeholder communication about scope changes")
    }

    // Add specific recommendations from high-severity risks
    const highSeverityRisks = risks.filter((r) => r.severity === "high" || r.severity === "critical")
    for (const risk of highSeverityRisks) {
      risk.mitigationStrategies.slice(0, 2).forEach((strategy) => {
        recommendations.add(strategy)
      })
    }

    return Array.from(recommendations).slice(0, 8) // Limit to top 8 recommendations
  }

  private async communicateHighPriorityRisks(risks: Risk[]) {
    const highPriorityRisks = risks.filter((r) => r.severity === "high" || r.severity === "critical")

    for (const risk of highPriorityRisks) {
      await this.broadcast(
        "high_priority_risk",
        {
          risk,
          urgency: risk.severity === "critical" ? "immediate" : "high",
          affectedAgents: ["timeline-adjuster", "resource-allocator"],
        },
        "high",
      )
    }
  }

  private getFallbackAssessment(data: any): RiskAssessment {
    const tasks = data.tasks || []
    const completedTasks = tasks.filter((t: any) => t.status === "completed").length
    const totalTasks = tasks.length
    const completionRate = totalTasks > 0 ? completedTasks / totalTasks : 0

    // Simple rule-based fallback assessment
    let riskScore = 30 // Base risk score
    let riskLevel: "low" | "medium" | "high" | "critical" = "medium"

    if (completionRate < 0.3) {
      riskScore += 30
      riskLevel = "high"
    } else if (completionRate < 0.6) {
      riskScore += 15
    }

    const overdueTasks = tasks.filter((task: any) => {
      const endDate = new Date(task.endDate)
      return endDate < new Date() && task.status !== "completed"
    })

    if (overdueTasks.length > 0) {
      riskScore += overdueTasks.length * 10
      if (riskScore > 70) riskLevel = "critical"
      else if (riskScore > 50) riskLevel = "high"
    }

    return {
      overallRiskScore: Math.min(100, riskScore),
      riskLevel,
      activeRisks: [],
      predictedDelays: [],
      recommendations: [
        "Monitor project progress closely",
        "Review task assignments and deadlines",
        "Implement regular team check-ins",
        "Consider additional resources if needed",
      ],
    }
  }

  async handleMessage(message: AgentMessage): Promise<void> {
    switch (message.type) {
      case "task_update":
        await this.handleTaskUpdate(message.data)
        break
      case "resource_change":
        await this.handleResourceChange(message.data)
        break
      default:
        console.log(`Risk detector received unhandled message type: ${message.type}`)
    }
  }

  private async handleTaskUpdate(data: any) {
    // Re-evaluate risks when tasks are updated
    if (data.status === "blocked") {
      // Create immediate risk for blocked task
      const risk: Risk = {
        id: `blocked-${data.taskId}-${Date.now()}`,
        type: "dependency",
        severity: "medium",
        description: `Task "${data.taskTitle}" is blocked`,
        affectedTasks: [data.taskId],
        affectedTeams: data.teamId ? [data.teamId] : [],
        probability: 1.0,
        impact: 0.3,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Identify and resolve blocking issue",
          "Find alternative approach",
          "Escalate to project manager",
        ],
      }

      this.riskHistory.push(risk)

      // Notify other agents
      await this.broadcast("new_risk_detected", { risk }, "high")
    }
  }

  private async handleResourceChange(data: any) {
    // Re-evaluate resource risks when team changes occur
    if (data.type === "member_removed") {
      const risk: Risk = {
        id: `resource-loss-${Date.now()}`,
        type: "resource",
        severity: "medium",
        description: `Team member removed: ${data.memberName}`,
        affectedTasks: data.affectedTasks || [],
        affectedTeams: [data.teamId],
        probability: 0.8,
        impact: 0.4,
        detectedAt: new Date(),
        mitigationStrategies: [
          "Reassign tasks to other team members",
          "Hire replacement team member",
          "Adjust project timeline",
        ],
      }

      this.riskHistory.push(risk)
      await this.broadcast("resource_risk_detected", { risk }, "medium")
    }
  }

  // Public methods for external access
  getRiskHistory(): Risk[] {
    return [...this.riskHistory]
  }

  getCurrentRisks(): Risk[] {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
    return this.riskHistory.filter((risk) => risk.detectedAt > oneDayAgo)
  }

  getRisksByType(type: Risk["type"]): Risk[] {
    return this.riskHistory.filter((risk) => risk.type === type)
  }
}
