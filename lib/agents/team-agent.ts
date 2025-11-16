import { BaseAgent, type AgentMessage, AgentRegistry } from "./base-agent"

export interface TeamTask {
  id: string
  title: string
  status: "pending" | "in-progress" | "completed" | "blocked"
  assignee: string
  priority: "low" | "medium" | "high" | "critical"
  estimatedHours: number
  actualHours: number
  dependencies: string[]
  blockers: string[]
  dueDate: Date
  progress: number
}

export interface TeamMember {
  id: string
  name: string
  skills: string[]
  currentWorkload: number
  maxCapacity: number
  availability: "available" | "busy" | "unavailable"
}

export class TeamAgent extends BaseAgent {
  private teamId: string
  private tasks: Map<string, TeamTask> = new Map()
  private members: Map<string, TeamMember> = new Map()
  private blockers: string[] = []

  constructor(teamId: string, teamName: string) {
    super(`team-${teamId}`, `${teamName} Team Agent`)
    this.teamId = teamId

    // Subscribe to other agents
    this.subscribeToAgents()
  }

  private subscribeToAgents() {
    // Subscribe to dependency tracker and resource allocation agents
    const dependencyAgent = AgentRegistry.getAgent("dependency-tracker")
    const resourceAgent = AgentRegistry.getAgent("resource-allocator")

    if (dependencyAgent) dependencyAgent.subscribe(this.id)
    if (resourceAgent) resourceAgent.subscribe(this.id)
  }

  async process(data: { tasks: TeamTask[]; members: TeamMember[] }): Promise<any> {
    this.updateState({ status: "processing", currentTask: "Analyzing team status" })

    try {
      // Validate input data
      const tasks = Array.isArray(data?.tasks) ? data.tasks : []
      const members = Array.isArray(data?.members) ? data.members : []

      // Update internal state
      tasks.forEach((task) => this.tasks.set(task.id, task))
      members.forEach((member) => this.members.set(member.id, member))

      // Analyze team status using rule-based approach (no AI calls)
      const analysis = await this.analyzeTeamStatus()

      // Check for blockers and dependencies
      await this.checkBlockers()

      // Communicate with other agents
      await this.communicateStatus()

      this.updateState({ status: "active", confidence: analysis.confidence })

      return {
        teamId: this.teamId,
        status: analysis,
        recommendations: analysis.recommendations,
        blockers: this.blockers,
        workloadDistribution: this.calculateWorkloadDistribution(),
      }
    } catch (error) {
      console.error(`Team agent ${this.id} process error:`, error)
      this.updateState({ status: "error", confidence: 0 })

      // Return fallback result
      return {
        teamId: this.teamId,
        status: {
          confidence: 50,
          productivity: 75,
          bottlenecks: [],
          recommendations: ["Team analysis temporarily unavailable"],
          riskLevel: "medium",
        },
        recommendations: ["Team analysis temporarily unavailable"],
        blockers: [],
        workloadDistribution: [],
      }
    }
  }

  private async analyzeTeamStatus() {
    const tasks = Array.from(this.tasks.values())
    const members = Array.from(this.members.values())

    // Handle empty data gracefully
    if (tasks.length === 0 && members.length === 0) {
      return {
        confidence: 75,
        productivity: 80,
        bottlenecks: [],
        recommendations: ["No tasks or members assigned to analyze"],
        riskLevel: "low",
      }
    }

    // Rule-based analysis instead of AI
    const analysis = this.performRuleBasedAnalysis(tasks, members)

    return {
      confidence: 85, // High confidence in rule-based analysis
      productivity: analysis.productivity,
      bottlenecks: analysis.bottlenecks,
      recommendations: analysis.recommendations,
      riskLevel: analysis.riskLevel,
    }
  }

  private performRuleBasedAnalysis(tasks: TeamTask[], members: TeamMember[]) {
    const completedTasks = tasks.filter((t) => t.status === "completed")
    const inProgressTasks = tasks.filter((t) => t.status === "in-progress")
    const blockedTasks = tasks.filter((t) => t.status === "blocked")
    const overdueTasks = tasks.filter((t) => new Date() > t.dueDate && t.status !== "completed")

    // Calculate productivity
    const productivity = this.calculateProductivity()

    // Identify bottlenecks
    const bottlenecks = this.identifyBottlenecks()

    // Generate recommendations
    const recommendations = this.generateRuleBasedRecommendations(tasks, members, {
      completedTasks: completedTasks.length,
      inProgressTasks: inProgressTasks.length,
      blockedTasks: blockedTasks.length,
      overdueTasks: overdueTasks.length,
    })

    // Assess risk level
    const riskLevel = this.assessRiskLevel()

    return {
      productivity,
      bottlenecks,
      recommendations,
      riskLevel,
    }
  }

  private generateRuleBasedRecommendations(tasks: TeamTask[], members: TeamMember[], stats: any): string[] {
    const recommendations: string[] = []

    // Task completion recommendations
    if (stats.completedTasks === 0 && tasks.length > 0) {
      recommendations.push("Focus on completing at least one task to build momentum")
    } else if (stats.completedTasks / tasks.length < 0.3) {
      recommendations.push("Accelerate task completion - consider breaking down complex tasks")
    }

    // Blocked tasks recommendations
    if (stats.blockedTasks > 0) {
      recommendations.push(`Prioritize unblocking ${stats.blockedTasks} stalled tasks`)
    }

    // Overdue tasks recommendations
    if (stats.overdueTasks > 0) {
      recommendations.push(`Address ${stats.overdueTasks} overdue tasks immediately`)
    }

    // Workload recommendations
    const overloadedMembers = members.filter((m) => m.currentWorkload > m.maxCapacity * 0.9)
    if (overloadedMembers.length > 0) {
      recommendations.push(`Redistribute workload for ${overloadedMembers.length} overloaded team members`)
    }

    const underutilizedMembers = members.filter((m) => m.currentWorkload < m.maxCapacity * 0.5)
    if (underutilizedMembers.length > 0) {
      recommendations.push(`Assign additional tasks to ${underutilizedMembers.length} underutilized members`)
    }

    // Progress recommendations
    const avgProgress = tasks.reduce((sum, t) => sum + t.progress, 0) / tasks.length
    if (avgProgress < 30) {
      recommendations.push("Implement daily progress check-ins to improve task advancement")
    }

    // Default recommendation if none generated
    if (recommendations.length === 0) {
      recommendations.push("Team performance is on track - continue current practices")
    }

    return recommendations.slice(0, 4) // Limit to top 4 recommendations
  }

  private calculateProductivity(): number {
    const tasks = Array.from(this.tasks.values())
    if (tasks.length === 0) return 100

    const completedTasks = tasks.filter((t) => t.status === "completed")
    const totalEstimated = tasks.reduce((sum, t) => sum + t.estimatedHours, 0)
    const totalActual = tasks.reduce((sum, t) => sum + t.actualHours, 0)

    // Base productivity on completion rate and efficiency
    const completionRate = (completedTasks.length / tasks.length) * 100
    const efficiency = totalEstimated > 0 && totalActual > 0 ? (totalEstimated / totalActual) * 100 : 100

    return Math.round(completionRate * 0.6 + efficiency * 0.4)
  }

  private identifyBottlenecks(): string[] {
    const bottlenecks: string[] = []
    const members = Array.from(this.members.values())
    const tasks = Array.from(this.tasks.values())

    // Check for overloaded team members
    members.forEach((member) => {
      if (member.currentWorkload > member.maxCapacity * 0.9) {
        bottlenecks.push(`${member.name} is overloaded (${member.currentWorkload}/${member.maxCapacity} hours)`)
      }
    })

    // Check for blocked tasks
    const blockedTasks = tasks.filter((t) => t.status === "blocked")
    if (blockedTasks.length > 0) {
      bottlenecks.push(`${blockedTasks.length} tasks are currently blocked`)
    }

    // Check for high-priority stalled tasks
    const stalledHighPriorityTasks = tasks.filter(
      (t) => (t.priority === "high" || t.priority === "critical") && t.progress < 10,
    )
    if (stalledHighPriorityTasks.length > 0) {
      bottlenecks.push(`${stalledHighPriorityTasks.length} high-priority tasks have minimal progress`)
    }

    // Check for skill mismatches
    const unassignedTasks = tasks.filter((t) => !t.assignee || t.assignee === "")
    if (unassignedTasks.length > 0) {
      bottlenecks.push(`${unassignedTasks.length} tasks are unassigned`)
    }

    return bottlenecks
  }

  private assessRiskLevel(): "low" | "medium" | "high" | "critical" {
    const tasks = Array.from(this.tasks.values())
    const overdueTasks = tasks.filter((t) => new Date() > t.dueDate && t.status !== "completed")
    const blockedTasks = tasks.filter((t) => t.status === "blocked")
    const criticalTasks = tasks.filter((t) => t.priority === "critical")
    const stalledCriticalTasks = criticalTasks.filter((t) => t.progress < 20)

    if (stalledCriticalTasks.length > 0 || overdueTasks.length > 3) return "critical"
    if (overdueTasks.length > 1 || blockedTasks.length > 2) return "high"
    if (overdueTasks.length > 0 || blockedTasks.length > 0) return "medium"
    return "low"
  }

  private calculateWorkloadDistribution() {
    const members = Array.from(this.members.values())
    return members.map((member) => ({
      id: member.id,
      name: member.name,
      currentWorkload: member.currentWorkload,
      maxCapacity: member.maxCapacity,
      utilization: Math.round((member.currentWorkload / member.maxCapacity) * 100),
      availability: member.availability,
    }))
  }

  private async checkBlockers() {
    const tasks = Array.from(this.tasks.values())
    const newBlockers: string[] = []

    for (const task of tasks) {
      if (task.blockers.length > 0) {
        newBlockers.push(`Task "${task.title}" blocked by: ${task.blockers.join(", ")}`)
      }

      // Check dependency status
      for (const depId of task.dependencies) {
        const depTask = this.tasks.get(depId)
        if (depTask && depTask.status !== "completed") {
          newBlockers.push(`Task "${task.title}" waiting for "${depTask.title}"`)
        }
      }
    }

    this.blockers = newBlockers
  }

  private async communicateStatus() {
    const status = {
      teamId: this.teamId,
      taskCount: this.tasks.size,
      completedTasks: Array.from(this.tasks.values()).filter((t) => t.status === "completed").length,
      blockers: this.blockers,
      riskLevel: this.assessRiskLevel(),
      workloadUtilization: this.calculateAverageUtilization(),
    }

    // Notify dependency tracker of task status changes
    await this.sendMessage("dependency-tracker", "status_update", status, "medium")

    // Notify resource allocator if overloaded
    if (this.calculateAverageUtilization() > 90) {
      await this.sendMessage(
        "resource-allocator",
        "resource_request",
        {
          teamId: this.teamId,
          requestType: "additional_capacity",
          urgency: "high",
          details: status,
        },
        "high",
      )
    }
  }

  private calculateAverageUtilization(): number {
    const members = Array.from(this.members.values())
    if (members.length === 0) return 0

    const totalUtilization = members.reduce((sum, member) => sum + member.currentWorkload / member.maxCapacity, 0)

    return Math.round((totalUtilization / members.length) * 100)
  }

  async handleMessage(message: AgentMessage): Promise<void> {
    switch (message.type) {
      case "dependency_change":
        await this.handleDependencyChange(message.data)
        break
      case "resource_request":
        await this.handleResourceRequest(message.data)
        break
      case "timeline_update":
        await this.handleTimelineUpdate(message.data)
        break
      default:
        console.log(`Team agent ${this.id} received unhandled message type: ${message.type}`)
    }
  }

  private async handleDependencyChange(data: any) {
    // Update task dependencies based on changes from dependency tracker
    if (data.taskId && this.tasks.has(data.taskId)) {
      const task = this.tasks.get(data.taskId)!
      task.dependencies = data.newDependencies || task.dependencies
      this.tasks.set(data.taskId, task)
    }
  }

  private async handleResourceRequest(data: any) {
    // Handle resource allocation requests
    console.log(`Team ${this.teamId} received resource request:`, data)
  }

  private async handleTimelineUpdate(data: any) {
    // Update task timelines based on changes from timeline agent
    if (data.taskUpdates) {
      for (const update of data.taskUpdates) {
        if (this.tasks.has(update.taskId)) {
          const task = this.tasks.get(update.taskId)!
          task.dueDate = new Date(update.newDueDate)
          this.tasks.set(update.taskId, task)
        }
      }
    }
  }

  // Public methods for external access
  getTasks(): TeamTask[] {
    return Array.from(this.tasks.values())
  }

  getMembers(): TeamMember[] {
    return Array.from(this.members.values())
  }

  getBlockers(): string[] {
    return [...this.blockers]
  }
}
