import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { Concept } from '../../shared/types';

interface ConceptMapProps {
    concepts: Concept[];
}

interface D3Node {
    id: string;
    term: string;
    domain?: string;
    definition?: string;
    x?: number;
    y?: number;
    fx?: number | null;
    fy?: number | null;
}

interface D3Link {
    source: string;
    target: string;
    type: string;
}

const ConceptMap: React.FC<ConceptMapProps> = ({ concepts }) => {
    const d3Container = useRef<SVGSVGElement>(null);

    useEffect(() => {
        if (!concepts || concepts.length === 0 || !d3Container.current) return;

        // --- D3 Logic ---
        // 1. Prepare data for D3 (nodes and links)
        const nodes: D3Node[] = concepts.map(c => ({ 
            id: c.id, 
            term: c.term,
            domain: c.domain,
            definition: c.definition
        }));
        
        const links: D3Link[] = [];
        concepts.forEach(c => {
            c.relationships?.forEach(rel => {
                // Ensure target exists before creating link
                if (concepts.some(targetConcept => targetConcept.id === rel.targetConceptId)) {
                   links.push({ 
                     source: c.id, 
                     target: rel.targetConceptId, 
                     type: rel.type 
                   });
                }
            });
        });

        const svg = d3.select(d3Container.current);
        svg.selectAll("*").remove(); // Clear previous render

        const width = d3Container.current.clientWidth || 500;
        const height = d3Container.current.clientHeight || 500;

        // 2. Create simulation
        const simulation = d3.forceSimulation<d3.SimulationNodeDatum>()
            .force("link", d3.forceLink<d3.SimulationNodeDatum, d3.SimulationLinkDatum<d3.SimulationNodeDatum>>()
                .id((d: any) => d.id)
                .distance(100))
            .force("charge", d3.forceManyBody().strength(-150))
            .force("center", d3.forceCenter(width / 2, height / 2));

        // 3. Define colors, elements (links, nodes, text)
        const colorScale = d3.scaleOrdinal(d3.schemeCategory10); // Color by domain

        // Add a group for links
        const linkGroup = svg.append("g")
            .attr("class", "links");
        
        const link = linkGroup.selectAll("line")
            .data(links)
            .enter()
            .append("line")
            .attr("stroke", "#999")
            .attr("stroke-opacity", 0.6)
            .attr("stroke-width", 1.5);

        // Add a group for nodes
        const nodeGroup = svg.append("g")
            .attr("class", "nodes");
        
        const node = nodeGroup.selectAll("circle")
            .data(nodes)
            .enter()
            .append("circle")
            .attr("r", 8) // Node radius
            .attr("fill", d => colorScale(d.domain || 'general')) // Color by domain
            .attr("stroke", "#fff")
            .attr("stroke-width", 1.5)
            .call(drag(simulation) as any); // Add drag behavior

         // Add tooltips
         node.append("title")
            .text(d => `${d.term}: ${d.definition || 'No definition available'}`);

         // Add a group for labels
         const labelGroup = svg.append("g")
            .attr("class", "labels");
        
         const labels = labelGroup.selectAll("text")
            .data(nodes)
            .enter()
            .append("text")
            .attr("dx", 12)
            .attr("dy", ".35em")
            .style("font-size", "10px")
            .text(d => d.term);

        // 4. Simulation tick function
        simulation.nodes(nodes as d3.SimulationNodeDatum[]);
        (simulation.force("link") as d3.ForceLink<d3.SimulationNodeDatum, d3.SimulationLinkDatum<d3.SimulationNodeDatum>>)
            .links(links as d3.SimulationLinkDatum<d3.SimulationNodeDatum>[]);

        simulation.on("tick", () => {
            link
                .attr("x1", (d: any) => d.source.x)
                .attr("y1", (d: any) => d.source.y)
                .attr("x2", (d: any) => d.target.x)
                .attr("y2", (d: any) => d.target.y);

            node
                .attr("cx", (d: any) => d.x)
                .attr("cy", (d: any) => d.y);

            labels
                .attr("x", (d: any) => d.x)
                .attr("y", (d: any) => d.y);
        });

    }, [concepts]); // Redraw when concepts change


    // --- D3 Drag Helper ---
    function drag(simulation: d3.Simulation<d3.SimulationNodeDatum, undefined>) {
        function dragstarted(event: d3.D3DragEvent<SVGCircleElement, any, any>) {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            event.subject.fx = event.subject.x;
            event.subject.fy = event.subject.y;
        }
        
        function dragged(event: d3.D3DragEvent<SVGCircleElement, any, any>) {
            event.subject.fx = event.x;
            event.subject.fy = event.y;
        }
        
        function dragended(event: d3.D3DragEvent<SVGCircleElement, any, any>) {
            if (!event.active) simulation.alphaTarget(0);
            event.subject.fx = null;
            event.subject.fy = null;
        }
        
        return d3.drag<SVGCircleElement, any>()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended);
    }

    return (
        <div className="ConceptMap">
            <h2>Concept Map</h2>
            {concepts.length === 0 ? (
                <p>No concepts available. Generate notes first to extract concepts.</p>
            ) : (
                <svg 
                    ref={d3Container} 
                    style={{ width: '100%', height: '500px', border: '1px solid lightgray', borderRadius: '4px' }}
                />
            )}
        </div>
    );
};

export default ConceptMap; 