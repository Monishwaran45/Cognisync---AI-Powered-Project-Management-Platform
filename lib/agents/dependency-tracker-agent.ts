import { BaseAgent, type AgentMessage } from "./base-agent"

export interface DependencyNode {
  id: string
  title: string
  type: "task" | "milestone" | "deliverable"
  status: "not_started" | "in_progress" | "completed" | "blocked"
  dependencies: string[]
  dependents: string[]
  estimatedHours: number
  actualHours: number
  startDate: Date
  endDate: Date
  teamId?: string
  priority: "low" | "medium" | "high" | "critical"
  progress: number
}

export interface DependencyEdge {
  id: string
  from: string
  to: string
  type: "finish_to_start" | "start_to_start" | "finish_to_finish" | "start_to_finish"
  lag: number // in days
  critical: boolean
}

export interface DependencyAnalysis {
  nodes: DependencyNode[]
  edges: DependencyEdge[]
  criticalPath: string[]
  circularDependencies: string[][]
  healthScore: number
  bottlenecks: Array<{
    nodeId: string
    reason: string
    impact: "low" | "medium" | "high" | "critical"
    recommendations: string[]
  }>
  riskFactors: Array<{
    type: string
    severity: "low" | "medium" | "high" | "critical"
    description: string
    affectedNodes: string[]
  }>
}

export class DependencyTrackerAgent extends BaseAgent {
  private dependencyGraph: Map<string, DependencyNode> = new Map()
  private edges: Map<string, DependencyEdge> = new Map()
  private criticalPath: string[] = []

  constructor() {
    super("dependency-tracker", "Dependency Tracker Agent")
  }

  async process(data: { tasks: any[]; dependencies: any[] }): Promise<DependencyAnalysis> {
    this.updateState({ status: "processing", currentTask: "Analyzing project dependencies" })

    // Build dependency graph
    this.buildDependencyGraph(data.tasks, data.dependencies)

    // Find critical path
    const criticalPath = this.calculateCriticalPath()

    // Detect circular dependencies
    const circularDependencies = this.detectCircularDependencies()

    // Analyze dependency health using rule-based approach
    const healthAnalysis = await this.analyzeDependencyHealthRuleBased()

    // Identify bottlenecks
    const bottlenecks = this.identifyBottlenecks()

    // Assess risk factors
    const riskFactors = this.assessRiskFactors()

    const analysis: DependencyAnalysis = {
      nodes: Array.from(this.dependencyGraph.values()),
      edges: Array.from(this.edges.values()),
      criticalPath,
      circularDependencies,
      healthScore: healthAnalysis.healthScore,
      bottlenecks,
      riskFactors,
    }

    this.updateState({
      status: "active",
      confidence: healthAnalysis.confidence,
      currentTask: "Monitoring dependencies",
    })

    return analysis
  }

  private buildDependencyGraph(tasks: any[], dependencies: any[]) {
    // Clear existing graph
    this.dependencyGraph.clear()
    this.edges.clear()

    // Create nodes from tasks
    for (const task of tasks) {
      const node: DependencyNode = {
        id: task.id,
        title: task.title || `Task ${task.id}`,
        type: task.type || "task",
        status: task.status || "not_started",
        dependencies: [],
        dependents: [],
        estimatedHours: task.estimatedHours || 0,
        actualHours: task.actualHours || 0,
        startDate: new Date(task.startDate || Date.now()),
        endDate: new Date(task.endDate || Date.now()),
        teamId: task.teamId,
        priority: task.priority || "medium",
        progress: task.progress || 0,
      }
      this.dependencyGraph.set(task.id, node)
    }

    // Create edges from dependencies
    for (const dep of dependencies) {
      const edge: DependencyEdge = {
        id: `${dep.from}-${dep.to}`,
        from: dep.from,
        to: dep.to,
        type: dep.type || "finish_to_start",
        lag: dep.lag || 0,
        critical: false, // Will be determined by critical path analysis
      }
      this.edges.set(edge.id, edge)

      // Update node dependencies
      const fromNode = this.dependencyGraph.get(dep.from)
      const toNode = this.dependencyGraph.get(dep.to)

      if (fromNode && toNode) {
        if (!toNode.dependencies.includes(dep.from)) {
          toNode.dependencies.push(dep.from)
        }
        if (!fromNode.dependents.includes(dep.to)) {
          fromNode.dependents.push(dep.to)
        }
      }
    }
  }

  private calculateCriticalPath(): string[] {
    const nodes = Array.from(this.dependencyGraph.values())
    const nodeMap = new Map(nodes.map((node) => [node.id, node]))

    // Initialize early start and finish times
    const earlyStart = new Map<string, number>()
    const earlyFinish = new Map<string, number>()
    const lateStart = new Map<string, number>()
    const lateFinish = new Map<string, number>()
    const slack = new Map<string, number>()

    // Forward pass - calculate early start and finish
    const visited = new Set<string>()
    const calculateEarly = (nodeId: string): void => {
      if (visited.has(nodeId)) return
      visited.add(nodeId)

      const node = nodeMap.get(nodeId)
      if (!node) return

      let maxEarlyFinish = 0

      // Process all dependencies first
      for (const depId of node.dependencies) {
        calculateEarly(depId)
        const depEarlyFinish = earlyFinish.get(depId) || 0
        maxEarlyFinish = Math.max(maxEarlyFinish, depEarlyFinish)
      }

      const duration = node.estimatedHours / 8 || 1 // Convert hours to days
      earlyStart.set(nodeId, maxEarlyFinish)
      earlyFinish.set(nodeId, maxEarlyFinish + duration)
    }

    // Calculate early times for all nodes
    for (const node of nodes) {
      calculateEarly(node.id)
    }

    // Find project end time
    const projectEndTime = Math.max(...Array.from(earlyFinish.values()))

    // Backward pass - calculate late start and finish
    const visitedBackward = new Set<string>()
    const calculateLate = (nodeId: string): void => {
      if (visitedBackward.has(nodeId)) return
      visitedBackward.add(nodeId)

      const node = nodeMap.get(nodeId)
      if (!node) return

      // If this is an end node (no dependents), late finish = early finish
      if (node.dependents.length === 0) {
        lateFinish.set(nodeId, earlyFinish.get(nodeId) || 0)
      } else {
        let minLateStart = Number.POSITIVE_INFINITY

        // Process all dependents first
        for (const depId of node.dependents) {
          calculateLate(depId)
          const depLateStart = lateStart.get(depId) || 0
          minLateStart = Math.min(minLateStart, depLateStart)
        }

        lateFinish.set(nodeId, minLateStart === Number.POSITIVE_INFINITY ? earlyFinish.get(nodeId) || 0 : minLateStart)
      }

      const duration = node.estimatedHours / 8 || 1
      const nodeLateFin = lateFinish.get(nodeId) || 0
      lateStart.set(nodeId, nodeLateFin - duration)
    }

    // Calculate late times for all nodes
    for (const node of nodes) {
      calculateLate(node.id)
    }

    // Calculate slack and identify critical path
    const criticalNodes: string[] = []

    for (const node of nodes) {
      const es = earlyStart.get(node.id) || 0
      const ls = lateStart.get(node.id) || 0
      const nodeSlack = ls - es

      slack.set(node.id, nodeSlack)

      if (Math.abs(nodeSlack) < 0.1) {
        // Critical if slack is essentially zero
        criticalNodes.push(node.id)
      }
    }

    // Mark critical edges
    for (const edge of this.edges.values()) {
      if (criticalNodes.includes(edge.from) && criticalNodes.includes(edge.to)) {
        edge.critical = true
      }
    }

    this.criticalPath = criticalNodes
    return criticalNodes
  }

  private detectCircularDependencies(): string[][] {
    const visited = new Set<string>()
    const recursionStack = new Set<string>()
    const cycles: string[][] = []

    const dfs = (nodeId: string, path: string[]): void => {
      if (recursionStack.has(nodeId)) {
        // Found a cycle
        const cycleStart = path.indexOf(nodeId)
        if (cycleStart !== -1) {
          cycles.push(path.slice(cycleStart).concat([nodeId]))
        }
        return
      }

      if (visited.has(nodeId)) return

      visited.add(nodeId)
      recursionStack.add(nodeId)

      const node = this.dependencyGraph.get(nodeId)
      if (node) {
        for (const depId of node.dependents) {
          dfs(depId, [...path, nodeId])
        }
      }

      recursionStack.delete(nodeId)
    }

    for (const nodeId of this.dependencyGraph.keys()) {
      if (!visited.has(nodeId)) {
        dfs(nodeId, [])
      }
    }

    return cycles
  }

  private async analyzeDependencyHealthRuleBased() {
    const nodes = Array.from(this.dependencyGraph.values())
    const edges = Array.from(this.edges.values())

    let healthScore = 100
    let confidence = 95

    // Factor 1: Circular Dependencies (Critical - 30 points)
    const circularDeps = this.detectCircularDependencies()
    if (circularDeps.length > 0) {
      healthScore -= Math.min(30, circularDeps.length * 15)
    }

    // Factor 2: Critical Path Length (15 points)
    const criticalPathLength = this.criticalPath.length
    const totalNodes = nodes.length
    if (totalNodes > 0) {
      const criticalPathRatio = criticalPathLength / totalNodes
      if (criticalPathRatio > 0.7) {
        healthScore -= 15 // Very long critical path
      } else if (criticalPathRatio > 0.5) {
        healthScore -= 10
      } else if (criticalPathRatio > 0.3) {
        healthScore -= 5
      }
    }

    // Factor 3: Blocked Tasks (20 points)
    const blockedTasks = nodes.filter((node) => node.status === "blocked").length
    if (blockedTasks > 0) {
      healthScore -= Math.min(20, blockedTasks * 5)
    }

    // Factor 4: Dependency Complexity (15 points)
    const avgDependencies =
      nodes.length > 0 ? nodes.reduce((sum, node) => sum + node.dependencies.length, 0) / nodes.length : 0

    if (avgDependencies > 5) {
      healthScore -= 15 // Very complex
    } else if (avgDependencies > 3) {
      healthScore -= 10
    } else if (avgDependencies > 2) {
      healthScore -= 5
    }

    // Factor 5: Cross-team Dependencies (10 points)
    const crossTeamDeps = edges.filter((edge) => {
      const fromNode = this.dependencyGraph.get(edge.from)
      const toNode = this.dependencyGraph.get(edge.to)
      return fromNode && toNode && fromNode.teamId !== toNode.teamId
    }).length

    if (crossTeamDeps > edges.length * 0.3) {
      healthScore -= 10 // High cross-team dependency
    } else if (crossTeamDeps > edges.length * 0.2) {
      healthScore -= 5
    }

    // Factor 6: Task Status Distribution (10 points)
    const completedTasks = nodes.filter((node) => node.status === "completed").length
    const inProgressTasks = nodes.filter((node) => node.status === "in_progress").length
    const notStartedTasks = nodes.filter((node) => node.status === "not_started").length

    if (nodes.length > 0) {
      const completionRate = completedTasks / nodes.length
      const progressRate = inProgressTasks / nodes.length

      // Penalize if too many tasks are not started and project is underway
      if (completionRate > 0.1 && notStartedTasks / nodes.length > 0.7) {
        healthScore -= 10
      }
    }

    // Adjust confidence based on data quality
    if (nodes.length === 0) confidence -= 40
    if (edges.length === 0) confidence -= 20

    const nodesWithDates = nodes.filter(
      (node) => node.startDate && node.endDate && node.startDate.getTime() !== node.endDate.getTime(),
    ).length

    if (nodes.length > 0) {
      const dateQuality = nodesWithDates / nodes.length
      confidence -= (1 - dateQuality) * 20
    }

    return {
      healthScore: Math.max(0, Math.min(100, Math.round(healthScore))),
      confidence: Math.max(50, Math.min(100, Math.round(confidence))),
      factors: {
        circularDependencies: circularDeps.length,
        criticalPathRatio: totalNodes > 0 ? criticalPathLength / totalNodes : 0,
        blockedTasks,
        avgDependencies,
        crossTeamDependencies: crossTeamDeps,
        completionRate: nodes.length > 0 ? completedTasks / nodes.length : 0,
      },
    }
  }

  private identifyBottlenecks() {
    const bottlenecks = []
    const nodes = Array.from(this.dependencyGraph.values())

    for (const node of nodes) {
      const issues = []
      let impact: "low" | "medium" | "high" | "critical" = "low"
      const recommendations: string[] = []

      // Check if node is on critical path
      const isOnCriticalPath = this.criticalPath.includes(node.id)

      // Check for high dependency count
      if (node.dependencies.length > 5) {
        issues.push(`Has ${node.dependencies.length} dependencies`)
        impact = "medium"
        recommendations.push("Consider breaking down into smaller tasks")
        recommendations.push("Review if all dependencies are truly necessary")
      }

      // Check for high dependent count (bottleneck)
      if (node.dependents.length > 5) {
        issues.push(`Blocks ${node.dependents.length} other tasks`)
        impact = node.dependents.length > 10 ? "critical" : "high"
        recommendations.push("Prioritize completion of this task")
        recommendations.push("Consider parallel execution where possible")
      }

      // Check if blocked
      if (node.status === "blocked") {
        issues.push("Currently blocked")
        impact = isOnCriticalPath ? "critical" : "high"
        recommendations.push("Identify and resolve blocking issues immediately")
        recommendations.push("Consider alternative approaches or workarounds")
      }

      // Check for overdue tasks
      const now = new Date()
      if (node.endDate < now && node.status !== "completed") {
        issues.push(`Overdue by ${Math.ceil((now.getTime() - node.endDate.getTime()) / (1000 * 60 * 60 * 24))} days`)
        impact = isOnCriticalPath ? "critical" : "high"
        recommendations.push("Reassess timeline and resource allocation")
        recommendations.push("Consider scope reduction or deadline extension")
      }

      // Check for low progress on in-progress tasks
      if (node.status === "in_progress" && node.progress < 25) {
        const daysSinceStart = Math.ceil((now.getTime() - node.startDate.getTime()) / (1000 * 60 * 60 * 24))
        if (daysSinceStart > 7) {
          issues.push(`Low progress (${node.progress}%) after ${daysSinceStart} days`)
          impact = isOnCriticalPath ? "high" : "medium"
          recommendations.push("Review task complexity and resource allocation")
          recommendations.push("Provide additional support or training")
        }
      }

      if (issues.length > 0) {
        bottlenecks.push({
          nodeId: node.id,
          reason: issues.join(", "),
          impact,
          recommendations: recommendations.slice(0, 3), // Limit to top 3 recommendations
        })
      }
    }

    // Sort by impact severity
    const impactOrder = { critical: 4, high: 3, medium: 2, low: 1 }
    bottlenecks.sort((a, b) => impactOrder[b.impact] - impactOrder[a.impact])

    return bottlenecks.slice(0, 10) // Return top 10 bottlenecks
  }

  private assessRiskFactors() {
    const riskFactors = []
    const nodes = Array.from(this.dependencyGraph.values())
    const edges = Array.from(this.edges.values())

    // Risk 1: Circular Dependencies
    const circularDeps = this.detectCircularDependencies()
    if (circularDeps.length > 0) {
      riskFactors.push({
        type: "Circular Dependencies",
        severity: "critical" as const,
        description: `${circularDeps.length} circular dependency chains detected that will prevent project completion`,
        affectedNodes: circularDeps.flat(),
      })
    }

    // Risk 2: Critical Path Concentration
    const criticalPathLength = this.criticalPath.length
    if (criticalPathLength > nodes.length * 0.6) {
      riskFactors.push({
        type: "Critical Path Risk",
        severity: "high" as const,
        description: `${Math.round((criticalPathLength / nodes.length) * 100)}% of tasks are on the critical path, leaving no buffer for delays`,
        affectedNodes: this.criticalPath,
      })
    }

    // Risk 3: Resource Concentration
    const teamTaskCount = new Map<string, number>()
    nodes.forEach((node) => {
      if (node.teamId) {
        teamTaskCount.set(node.teamId, (teamTaskCount.get(node.teamId) || 0) + 1)
      }
    })

    const maxTeamTasks = Math.max(...Array.from(teamTaskCount.values()))
    if (maxTeamTasks > nodes.length * 0.5) {
      const concentratedTeam = Array.from(teamTaskCount.entries()).find(([_, count]) => count === maxTeamTasks)?.[0]

      riskFactors.push({
        type: "Resource Concentration",
        severity: "medium" as const,
        description: `Team ${concentratedTeam} has ${Math.round((maxTeamTasks / nodes.length) * 100)}% of all tasks, creating a single point of failure`,
        affectedNodes: nodes.filter((node) => node.teamId === concentratedTeam).map((node) => node.id),
      })
    }

    // Risk 4: Blocked Tasks
    const blockedTasks = nodes.filter((node) => node.status === "blocked")
    if (blockedTasks.length > 0) {
      const severity = blockedTasks.some((task) => this.criticalPath.includes(task.id)) ? "high" : "medium"
      riskFactors.push({
        type: "Blocked Tasks",
        severity: severity as const,
        description: `${blockedTasks.length} tasks are currently blocked, potentially delaying dependent work`,
        affectedNodes: blockedTasks.map((task) => task.id),
      })
    }

    // Risk 5: Cross-team Dependencies
    const crossTeamEdges = edges.filter((edge) => {
      const fromNode = this.dependencyGraph.get(edge.from)
      const toNode = this.dependencyGraph.get(edge.to)
      return fromNode && toNode && fromNode.teamId && toNode.teamId && fromNode.teamId !== toNode.teamId
    })

    if (crossTeamEdges.length > edges.length * 0.3) {
      riskFactors.push({
        type: "Cross-team Coordination",
        severity: "medium" as const,
        description: `${Math.round((crossTeamEdges.length / edges.length) * 100)}% of dependencies cross team boundaries, increasing coordination complexity`,
        affectedNodes: crossTeamEdges.flatMap((edge) => [edge.from, edge.to]),
      })
    }

    // Risk 6: Overdue Tasks
    const now = new Date()
    const overdueTasks = nodes.filter((node) => node.endDate < now && node.status !== "completed")

    if (overdueTasks.length > 0) {
      const severity = overdueTasks.some((task) => this.criticalPath.includes(task.id)) ? "critical" : "high"
      riskFactors.push({
        type: "Schedule Delays",
        severity: severity as const,
        description: `${overdueTasks.length} tasks are overdue, indicating potential schedule slippage`,
        affectedNodes: overdueTasks.map((task) => task.id),
      })
    }

    return riskFactors.slice(0, 8) // Return top 8 risk factors
  }

  async handleMessage(message: AgentMessage): Promise<void> {
    switch (message.type) {
      case "dependency_update":
        await this.handleDependencyUpdate(message.data)
        break
      case "task_status_change":
        await this.handleTaskStatusChange(message.data)
        break
      default:
        console.log(`Dependency tracker received unhandled message type: ${message.type}`)
    }
  }

  private async handleDependencyUpdate(data: any) {
    // Update dependency graph when dependencies change
    if (data.taskId && this.dependencyGraph.has(data.taskId)) {
      const node = this.dependencyGraph.get(data.taskId)!

      if (data.newDependencies) {
        node.dependencies = data.newDependencies
      }

      // Recalculate critical path
      this.criticalPath = this.calculateCriticalPath()

      // Check for new circular dependencies
      const circularDeps = this.detectCircularDependencies()
      if (circularDeps.length > 0) {
        // Alert other agents about circular dependencies
        await this.sendMessage(
          "risk-detector",
          "dependency_update",
          {
            type: "circular_dependency_detected",
            cycles: circularDeps,
            affectedTasks: circularDeps.flat(),
          },
          "high",
        )
      }
    }
  }

  private async handleTaskStatusChange(data: any) {
    // Update task status in dependency graph
    if (data.taskId && this.dependencyGraph.has(data.taskId)) {
      const node = this.dependencyGraph.get(data.taskId)!
      node.status = data.newStatus
      node.progress = data.progress || node.progress

      // If task is completed, notify dependent tasks
      if (data.newStatus === "completed") {
        for (const dependentId of node.dependents) {
          await this.sendMessage(
            `team-${dependentId.split("-")[0]}`,
            "task_status_change",
            {
              type: "dependency_completed",
              completedTaskId: data.taskId,
              dependentTaskId: dependentId,
            },
            "medium",
          )
        }
      }
    }
  }

  // Public methods for external access
  getCriticalPath(): string[] {
    return [...this.criticalPath]
  }

  getNodeById(nodeId: string): DependencyNode | undefined {
    return this.dependencyGraph.get(nodeId)
  }

  getCircularDependencies(): string[][] {
    return this.detectCircularDependencies()
  }

  getDependencyGraph(): Map<string, DependencyNode> {
    return new Map(this.dependencyGraph)
  }
}
