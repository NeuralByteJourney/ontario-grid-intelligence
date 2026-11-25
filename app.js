
const DATA_URL = "data/processed/november_2026.json";

let records = [];

const fuels = [
    { key: "nuclear_mw", name: "Nuclear", color: "#6366f1" },
    { key: "gas_mw", name: "Gas", color: "#f97316" },
    { key: "hydro_mw", name: "Hydro", color: "#2563eb" },
    { key: "wind_mw", name: "Wind", color: "#14b8a6" },
    { key: "solar_mw", name: "Solar", color: "#eab308" },
    { key: "biofuel_mw", name: "Biofuel", color: "#84cc16" }
];

const config = {
    responsive: true,
    displaylogo: false
};

const layout = {
    autosize: true,
    height: 340,
    paper_bgcolor: "white",
    plot_bgcolor: "white",
    font: {
        family: "Arial",
        color: "#14283f"
    },
    margin: { t: 25, b: 65, l: 65, r: 25 },
    legend: {
        orientation: "h",
        y: -0.22
    }
};

const hours = Array.from(
    { length: 24 },
    (_, i) => i + 1
);

const formatNumber = value =>
    Number.isFinite(value)
        ? Math.round(value).toLocaleString("en-CA")
        : "N/A";

function average(values) {
    const valid = values.filter(Number.isFinite);

    return valid.length
        ? valid.reduce((a, b) => a + b, 0) / valid.length
        : NaN;
}

function lineTrace(data, key, name, color, dash = "solid") {
    return {
        x: data.map(r => r.hour),
        y: data.map(r => r[key]),
        name,
        type: "scatter",
        mode: "lines",
        line: {
            color,
            width: 2.5,
            dash
        }
    };
}

function draw(id, traces, yTitle, selectedHour) {

    Plotly.react(id, traces, {
        ...layout,

        xaxis: {
            title: "Hour ending",
            dtick: 3,
            range: [1, 24]
        },

        yaxis: {
            title: yTitle,
            gridcolor: "#e2e8f0"
        },

        shapes: [{
            type: "line",
            x0: selectedHour,
            x1: selectedHour,
            y0: 0,
            y1: 1,
            yref: "paper",
            line: {
                color: "#94a3b8",
                dash: "dot",
                width: 1.5
            }
        }]

    }, config);
}

function renderKPIs(day, selected) {

    const peak = Math.max(
        ...day.map(r => r.ontario_demand_mw)
    );

    const ramps = day
        .map(r => r.net_load_ramp_mw)
        .filter(Number.isFinite);

    const maxRamp = ramps.length
        ? Math.max(...ramps)
        : NaN;

    const mae = average(
        day.map(r => r.absolute_error_mw)
    );

    const kpis = [
        {
            label: "Selected-hour demand",
            value: formatNumber(selected.ontario_demand_mw),
            unit: "MW"
        },
        {
            label: "Daily peak demand",
            value: formatNumber(peak),
            unit: "MW"
        },
        {
            label: "Maximum net load ramp",
            value: formatNumber(maxRamp),
            unit: "MW/h"
        },
        {
            label: "Baseline forecast MAE",
            value: formatNumber(mae),
            unit: "MW"
        }
    ];

    document.getElementById("kpiGrid").innerHTML =
        kpis.map(kpi => `
            <div class="kpi-card">
                <div class="kpi-label">${kpi.label}</div>
                <div class="kpi-value">${kpi.value}</div>
                <div class="kpi-unit">${kpi.unit}</div>
            </div>
        `).join("");
}

function renderDashboard(updateFlow = true) {

    const date = document.getElementById("dateSelect").value;

    const hour = Number(
        document.getElementById("hourSelect").value
    );

    const day = records
        .filter(r => r.date === date)
        .sort((a, b) => a.hour - b.hour);

    const selected = day.find(r => r.hour === hour);

    if (!selected) return;

    renderKPIs(day, selected);
    renderStorage();
    renderMarkets();

    if (updateFlow !== false) renderSankey(selected);
    renderGenerationProfile(day, hour);
    renderRampChart(day, hour);

    // Ontario and market demand

    draw("demandChart", [
        lineTrace(
            day, "ontario_demand_mw",
            "Ontario demand", "#2563eb"
        ),
        lineTrace(
            day, "market_demand_mw",
            "Market demand", "#64748b", "dash"
        )
    ], "MW", hour);

    // Selected-hour generation mix

    Plotly.react("generationChart", [{
        type: "pie",
        hole: 0.55,
        labels: fuels.map(f => f.name),
        values: fuels.map(f => selected[f.key]),
        marker: {
            colors: fuels.map(f => f.color)
        },
        textinfo: "percent",
        hovertemplate:
            "%{label}<br>%{value:,.0f} MW" +
            "<br>%{percent}<extra></extra>"
    }], {
        ...layout,
        margin: { t: 15, b: 60, l: 15, r: 15 },
        annotations: [{
            text: formatNumber(selected.total_generation_mw)
                + "<br>MW",
            showarrow: false,
            font: { size: 19 },
            x: 0.5,
            y: 0.5
        }]
    }, config);

    // Net load and renewables

    draw("netLoadChart", [
        lineTrace(
            day, "ontario_demand_mw",
            "Ontario demand", "#2563eb"
        ),
        lineTrace(
            day, "net_load_mw",
            "Net load", "#0f766e"
        ),
        lineTrace(
            day, "wind_solar_mw",
            "Wind + solar", "#eab308"
        )
    ], "MW", hour);

    // Natural gas share

    draw("gasChart", [{
        x: day.map(r => r.hour),
        y: day.map(r => r.gas_share_pct),
        type: "scatter",
        mode: "lines",
        fill: "tozeroy",
        name: "Gas share",
        line: { color: "#f97316", width: 2 },
        fillcolor: "rgba(249,115,22,0.15)"
    }], "%", hour);

    // Historical forecasting baseline

    draw("forecastChart", [
        lineTrace(
            day, "ontario_demand_mw",
            "Actual demand", "#2563eb"
        ),
        lineTrace(
            day, "baseline_forecast_mw",
            "Same hour last week", "#9333ea", "dash"
        )
    ], "MW", hour);
}

function renderHeatmap(dates) {

    const lookup = new Map(
        records.map(r => [
            `${r.date}-${r.hour}`,
            r.ontario_demand_mw
        ])
    );

    const values = dates.map(date =>
        hours.map(hour =>
            lookup.get(`${date}-${hour}`) ?? null
        )
    );

    Plotly.react("heatmapChart", [{
        type: "heatmap",
        x: hours,
        y: dates,
        z: values,
        colorscale: "Viridis",
        colorbar: { title: "MW" },
        hovertemplate:
            "Date: %{y}<br>" +
            "Hour: %{x}<br>" +
            "Demand: %{z:,.0f} MW" +
            "<extra></extra>"
    }], {
        ...layout,
        height: 550,
        margin: { t: 15, b: 65, l: 110, r: 30 },
        xaxis: {
            title: "Hour ending",
            dtick: 2
        },
        yaxis: {
            type: "category",
            autorange: "reversed"
        }
    }, config);
}

// ==========================================
// Advanced Chart 1: Electricity flow
// ==========================================

// Reference-style power flow. Generation and demand are separate measurements;
// the diagram is illustrative and does not assert an energy balance.
function renderSankey(selected, markupOnly = false) {
    const container = document.getElementById("sankeyChart");
    const dayHours = [...new Set(records.filter(r => r.date === selected.date).map(r => r.hour))].sort((a,b) => a-b);
    const selectedIndex = dayHours.indexOf(selected.hour);
    const flowFuels = fuels.map(fuel => ({...fuel, value: Number.isFinite(selected[fuel.key]) ? selected[fuel.key] : null}));
    const maxOutput = Math.max(1, ...flowFuels.map(fuel => Math.max(0, fuel.value ?? 0)));
    const sourceY = index => 52 + index * 57;
    const fuelPaths = flowFuels.map((fuel,index) => {
        const value = fuel.value;
        const width = value > 0 ? Math.max(1, value / maxOutput * 26) : 1;
        const opacity = value > 0 ? .78 : .22;
        return `<path d="M 58 ${sourceY(index)} C 150 ${sourceY(index)}, 145 223, 220 223" fill="none" stroke="${fuel.color}" stroke-width="${width}" opacity="${opacity}"><title>${fuel.name}: ${formatNumber(value)} MW</title></path>`;
    }).join("");
    const sourceNodes = flowFuels.map((fuel,index) => `<g><circle cx="58" cy="${sourceY(index)}" r="7" fill="${fuel.color}"/><text x="72" y="${sourceY(index)+4}" class="flow-source-label">${fuel.name}</text><title>${fuel.name}: ${formatNumber(fuel.value)} MW</title></g>`).join("");
    const demand = selected.ontario_demand_mw;
    const demandWidth = Number.isFinite(demand) && demand > 0 ? 24 : 1;
    const markup = `
        <div class="flow-controls"><label for="flowHour">Hour ending <output id="flowHourValue">${selected.hour}</output></label>
        <input id="flowHour" type="range" min="0" max="${Math.max(0,dayHours.length-1)}" step="1" value="${selectedIndex}" ${dayHours.length < 2 ? "disabled" : ""} aria-valuetext="Hour ending ${selected.hour}">
        <p id="flowSummary">${selected.date} · HE ${selected.hour} · Demand ${formatNumber(demand)} MW</p></div>
        <svg class="power-flow" viewBox="0 0 500 400" role="img" aria-labelledby="flowTitle flowDescription">
        <title id="flowTitle">Ontario generation and demand, hour ending ${selected.hour}</title>
        <desc id="flowDescription">Fuel line widths are proportional to reported output. Generation and demand are separate measurements; imports, exports and losses are not shown.</desc>
        ${fuelPaths}
        <path d="M 312 223 L 392 223" stroke="#c9d5e3" stroke-width="${demandWidth}" fill="none"/>
        ${sourceNodes}
        <circle cx="266" cy="223" r="47" class="flow-grid-halo"/>
        <circle cx="266" cy="223" r="46" class="flow-grid-node"/>
        <text x="266" y="219" text-anchor="middle" class="flow-node-label">Ontario</text>
        <text x="266" y="238" text-anchor="middle" class="flow-node-subtitle">grid</text>
        <circle cx="433" cy="223" r="41" class="flow-demand-node"/>
        <text x="433" y="220" text-anchor="middle" class="flow-node-label">${formatNumber(demand)}</text>
        <text x="433" y="238" text-anchor="middle" class="flow-node-subtitle">MW demand</text>
        </svg>
        <ul class="flow-legend">${flowFuels.map(fuel => `<li><span style="background:${fuel.color}" aria-hidden="true"></span>${fuel.name}: <strong>${formatNumber(fuel.value)} MW</strong></li>`).join("")}</ul>
        <p class="flow-note">Fuel widths show reported output. Demand is shown separately; imports, exports and losses are not included.</p>`;
    if (markupOnly) return markup;
    container.innerHTML = markup;
    document.getElementById("flowHour").addEventListener("input", event => {
        const hour = dayHours[Number(event.target.value)];
        const row = records.find(r => r.date === selected.date && r.hour === hour);
        if (!row) return;
        document.getElementById("hourSelect").value = String(hour);
        // Retain the slider node so dragging and keyboard focus remain uninterrupted.
        renderDashboard(false);
        const activeSlider = document.getElementById("flowHour");
        activeSlider.setAttribute("aria-valuetext", `Hour ending ${hour}`);
        document.getElementById("flowHourValue").textContent = hour;
        document.getElementById("flowSummary").textContent = `${row.date} · HE ${hour} · Demand ${formatNumber(row.ontario_demand_mw)} MW`;
        const original = document.getElementById("sankeyChart");
        const staging = document.createElement("div");
        staging.innerHTML = renderSankey(row, true);
        original.querySelector("svg").replaceWith(staging.querySelector("svg"));
        original.querySelector(".flow-legend").replaceWith(staging.querySelector(".flow-legend"));
    });
}

// ==========================================
// Advanced Chart 3: Net load ramp
// ==========================================

function renderRampChart(day, selectedHour) {

    const ramps = day.map(
        r => r.net_load_ramp_mw
    );

    const colors = ramps.map(
        value => value >= 0
            ? "#ea580c"
            : "#2563eb"
    );

    const trace = {
        type: "bar",

        x: day.map(r => r.hour),
        y: ramps,

        marker: {
            color: colors
        },

        name: "Net load ramp",

        hovertemplate:
            "Hour ending: %{x}<br>" +
            "Ramp: %{y:,.0f} MW/h" +
            "<extra></extra>"
    };

    Plotly.react("rampChart", [trace], {

        ...layout,
        height: 350,
        showlegend: false,

        xaxis: {
            title: "Hour ending",
            dtick: 2
        },

        yaxis: {
            title: "Net load ramp (MW/h)",
            zeroline: true,
            zerolinecolor: "#14283f",
            zerolinewidth: 1.5,
            gridcolor: "#e2e8f0"
        },

        shapes: [{
            type: "line",
            x0: selectedHour,
            x1: selectedHour,
            y0: 0,
            y1: 1,
            yref: "paper",

            line: {
                color: "#64748b",
                dash: "dot",
                width: 1.5
            }
        }]

    }, config);
}

// ==========================================
// Advanced Chart 2: Generation profile
// ==========================================

function renderGenerationProfile(day, selectedHour) {

    const traces = fuels.map(fuel => ({

        x: day.map(r => r.hour),
        y: day.map(r => r[fuel.key]),

        name: fuel.name,
        type: "scatter",
        mode: "lines",

        stackgroup: "generation",

        line: {
            color: fuel.color,
            width: 0.6
        },

        fillcolor: fuel.color,

        hovertemplate:
            fuel.name +
            ": %{y:,.0f} MW" +
            "<extra></extra>"
    }));

    Plotly.react(
        "generationProfileChart",
        traces,
        {
            ...layout,
            height: 420,
            hovermode: "x unified",

            xaxis: {
                title: "Hour ending",
                dtick: 2,
                range: [1, 24]
            },

            yaxis: {
                title: "Generation (MW)",
                rangemode: "tozero",
                gridcolor: "#e2e8f0"
            },

            shapes: [{
                type: "line",
                x0: selectedHour,
                x1: selectedHour,
                y0: 0,
                y1: 1,
                yref: "paper",

                line: {
                    color: "#14283f",
                    width: 1.5,
                    dash: "dot"
                }
            }]
        },
        config
    );
}

// ==========================================
// Advanced Chart 4: 3D historical demand
// ==========================================

function renderSurface(dates) {

    const lookup = new Map(
        records.map(r => [
            `${r.date}-${r.hour}`,
            r.ontario_demand_mw
        ])
    );

    const dateIndices = dates.map(
        (_, i) => i
    );

    const zValues = dates.map(date =>
        hours.map(hour =>
            lookup.get(
                `${date}-${hour}`
            ) ?? null
        )
    );

    const trace = {

        type: "surface",

        x: hours,
        y: dateIndices,
        z: zValues,

        text: dates.map(date =>
            hours.map(() => date)
        ),

        colorscale: "Viridis",

        colorbar: {
            title: "MW",
            thickness: 15
        },

        contours: {
            z: {
                show: true,
                usecolormap: true,
                highlightcolor: "#ffffff",
                project: {
                    z: true
                }
            }
        },

        hovertemplate:
            "Date: %{text}<br>" +
            "Hour ending: %{x}<br>" +
            "Demand: %{z:,.0f} MW" +
            "<extra></extra>"
    };

    const tickIndices = dateIndices.filter(
        i => i % 4 === 0
            || i === dates.length - 1
    );

    Plotly.react("surfaceChart", [trace], {

        ...layout,

        height: 550,
        autosize: true,

        margin: {
            t: 10,
            b: 10,
            l: 10,
            r: 10
        },

        scene: {

            xaxis: {
                title: "Hour ending",
                dtick: 4
            },

            yaxis: {
                title: "Date",

                tickmode: "array",
                tickvals: tickIndices,

                ticktext: tickIndices.map(
                    i => dates[i].slice(5)
                )
            },

            zaxis: {
                title: "Demand (MW)"
            },

            camera: {
                eye: {
                    x: 1.6,
                    y: 1.8,
                    z: 1.1
                }
            },

            aspectratio: {
                x: 1.3,
                y: 1.5,
                z: 0.8
            }
        }

    }, config);
}

// Battery scenarios and optional browser-side price analytics.
let importedPrices = new Map();
let priceImportSummary = "";
let lastStorageResult = null;
let lastMarketDay = [];
const finite = Number.isFinite;
const decimal = (value, places = 1) => finite(value) ? value.toLocaleString("en-CA", {maximumFractionDigits: places, minimumFractionDigits: places}) : "N/A";
const observationKey = row => `${row.date}|${row.hour}`;
const selectedDay = () => records.filter(row => row.date === document.getElementById("dateSelect").value).sort((a,b) => a.hour-b.hour);

function simulateBattery(day, options) {
    const {power, energy, efficiency, initial, reserve, target} = options;
    if (![power, energy, efficiency, initial, reserve, target].every(finite) || power < 0 || energy <= 0 || efficiency <= 0 || efficiency > 1 || reserve < 0 || reserve > 1 || initial < reserve || initial > 1 || target < 0) {
        throw new Error("Use valid battery settings. Initial charge must be at least the minimum reserve.");
    }
    const ordered = [...day].sort((a,b) => a.hour-b.hour);
    if (ordered.length !== 24 || ordered.some((row,i) => row.hour !== i+1 || row.date !== ordered[0].date || !finite(row.net_load_mw))) {
        throw new Error("Storage requires one complete day: exactly one valid net-load observation for each hour HE 1–24. Select another date.");
    }
    const eta = Math.sqrt(efficiency), minimum = energy*reserve;
    let stored = energy*initial;
    const dispatch = ordered.map(row => {
        const start = stored;
        let charge = 0, discharge = 0;
        if (row.net_load_mw < target) {
            charge = Math.max(0, Math.min(power, target-row.net_load_mw, (energy-stored)/eta));
            stored += charge*eta;
        } else {
            discharge = Math.max(0, Math.min(power, row.net_load_mw-target, (stored-minimum)*eta));
            stored -= discharge/eta;
        }
        stored = Math.max(minimum, Math.min(energy, stored));
        return {date:row.date, hour:row.hour, original:row.net_load_mw, adjusted:row.net_load_mw+charge-discharge, charge, discharge, dispatch:discharge-charge, start, stored};
    });
    const charged = dispatch.reduce((sum,row) => sum+row.charge,0);
    const discharged = dispatch.reduce((sum,row) => sum+row.discharge,0);
    return {dispatch, options, charged, discharged, initialEnergy:energy*initial, finalEnergy:stored,
        losses:charged-discharged-(stored-energy*initial),
        peakReduction:Math.max(...ordered.map(row => row.net_load_mw))-Math.max(...dispatch.map(row => row.adjusted))};
}

function moduleKpis(id, items) {
    const node = document.getElementById(id);
    node.replaceChildren(...items.map(([label,value,unit]) => {
        const card = document.createElement("div"); card.className="kpi-card";
        for (const [className,text] of [["kpi-label",label],["kpi-value",value],["kpi-unit",unit]]) {
            const child = document.createElement("div"); child.className=className; child.textContent=text; card.append(child);
        }
        return card;
    }));
}
function modulePlot(id,traces,yTitle,extra={}) {
    const adjusted = traces.map(trace => ({connectgaps:false, ...trace}));
    Plotly.react(id,adjusted,{...layout,hovermode:"x unified",xaxis:{title:"Hour ending",dtick:3,range:[.5,24.5]},yaxis:{title:yTitle,gridcolor:"#e2e8f0"},...extra},config);
}
function clearModulePlots(ids) {
    ids.forEach(id => {const node=document.getElementById(id);if(node.data) Plotly.purge(node);node.replaceChildren();});
}
function renderStorage() {
    const status = document.getElementById("storageStatus");
    const output = document.getElementById("storageExport");
    try {
        const form = document.getElementById("storageForm");
        if (!form.checkValidity()) throw new Error("Check the battery inputs and their allowed ranges.");
        const read = id => Number(document.getElementById(id).value);
        const day = selectedDay();
        const targetInput = document.getElementById("batteryTarget").value.trim();
        const options = {power:read("batteryPower"),energy:read("batteryEnergy"),efficiency:read("batteryEfficiency")/100,initial:read("batteryInitial")/100,reserve:read("batteryReserve")/100,target:targetInput === "" ? average(day.map(row=>row.net_load_mw)) : Number(targetInput)};
        const result = simulateBattery(day, options);
        lastStorageResult = result;
        const rows=result.dispatch;
        const allPriced=rows.every(row => importedPrices.has(observationKey(row)));
        const cash=allPriced ? rows.reduce((sum,row)=>sum+row.dispatch*importedPrices.get(observationKey(row)),0) : NaN;
        moduleKpis("storageKpis",[["Daily net-load peak reduction",decimal(result.peakReduction),"MW"],["Energy delivered to grid",decimal(result.discharged),"MWh"],["Ending state of charge",decimal(result.finalEnergy/options.energy*100),"% of capacity"],["Energy cash flow",decimal(cash,2),allPriced ? "CAD · excludes energy inventory value" : "Import all 24 hourly prices to calculate"]]);
        status.classList.remove("is-error");
        status.textContent=`${rows[0].date} · Target ${decimal(options.target)} MW · Charged ${decimal(result.charged)} MWh · Conversion loss ${decimal(result.losses)} MWh · Start ${decimal(result.initialEnergy)} MWh / End ${decimal(result.finalEnergy)} MWh. ${allPriced ? "Cash flow uses your imported price series." : "Prices are optional for dispatch."}`;
        const x=rows.map(row=>row.hour);
        modulePlot("storageLoadChart",[{x,y:rows.map(r=>r.original),name:"Original net load",type:"scatter",mode:"lines",line:{color:"#64748b",dash:"dot"}},{x,y:rows.map(r=>r.adjusted),name:"After storage",type:"scatter",mode:"lines",line:{color:"#087f82",width:3}},{x,y:x.map(()=>options.target),name:"Target",type:"scatter",mode:"lines",line:{color:"#a182ca",dash:"dash"}}],"Net load (MW)");
        modulePlot("storageDispatchChart",[{x,y:rows.map(r=>r.discharge),name:"Discharge",type:"bar",marker:{color:"#087f82"}},{x,y:rows.map(r=>-r.charge),name:"Charge",type:"bar",marker:{color:"#6366f1"}}],"Power (MW)",{barmode:"relative"});
        modulePlot("storageSocChart",[{x:[0,...x],y:[result.initialEnergy,...rows.map(r=>r.stored)],name:"Stored energy",type:"scatter",mode:"lines+markers",line:{color:"#2563eb"}},{x:[0,24],y:[options.energy*options.reserve,options.energy*options.reserve],name:"Reserve",type:"scatter",mode:"lines",line:{color:"#f97316",dash:"dash"}}],"Stored energy (MWh)",{xaxis:{title:"Hour ending (0 = initial)",range:[0,24],dtick:3},yaxis:{title:"Stored energy (MWh)",range:[0,options.energy*1.05]}});
        output.disabled=false;
    } catch(error) {
        lastStorageResult=null;output.disabled=true;
        status.textContent=error.message;status.classList.add("is-error");
        document.getElementById("storageKpis").replaceChildren();
        clearModulePlots(["storageLoadChart","storageDispatchChart","storageSocChart"]);
    }
}

function marketSummary(day, prices) {
    const gaps=day.filter(r=>finite(r.market_demand_mw)&&finite(r.ontario_demand_mw)).map(r=>r.market_demand_mw-r.ontario_demand_mw);
    const priced=day.filter(row=>prices.has(observationKey(row)));
    const values=priced.map(row=>prices.get(observationKey(row)));
    const weighted=priced.filter(row=>finite(row.ontario_demand_mw)&&row.ontario_demand_mw>=0);
    const volume=weighted.reduce((sum,row)=>sum+row.ontario_demand_mw,0);
    return {meanGap:average(gaps),gapCount:gaps.length,priced,meanPrice:average(values),spread:values.length ? Math.max(...values)-Math.min(...values) : NaN,negativeCount:values.filter(p=>p<0).length,weightedPrice:volume>0 ? weighted.reduce((sum,row)=>sum+row.ontario_demand_mw*prices.get(observationKey(row)),0)/volume : NaN};
}
function renderMarkets() {
    const day=selectedDay(); lastMarketDay=day;
    if(!day.length)return;
    const summary=marketSummary(day,importedPrices);
    const demands=day.map(r=>r.ontario_demand_mw).filter(finite);
    moduleKpis("marketKpis",[["Ontario daily peak",demands.length?formatNumber(Math.max(...demands)):"N/A","MW"],["Mean market − Ontario gap",decimal(summary.meanGap),`MW · ${summary.gapCount} paired hours`],["Demand observations",String(day.length),"Selected date · expected 24 unique hours"],["Matched price hours",String(summary.priced.length),`${day.length} demand observations on selected date`]]);
    const x=day.map(r=>r.hour);
    modulePlot("marketDemandChart",[lineTrace(day,"ontario_demand_mw","Ontario demand","#2563eb"),lineTrace(day,"market_demand_mw","Market demand","#087f82")],"Demand (MW)");
    modulePlot("marketGapChart",[{x,y:day.map(r=>finite(r.market_demand_mw)&&finite(r.ontario_demand_mw)?r.market_demand_mw-r.ontario_demand_mw:null),type:"bar",name:"Market − Ontario",marker:{color:"#6366f1"}}],"Demand difference (MW)");
    const dates=[...new Set(records.map(row=>row.date))].sort();
    const daily=dates.map(date=>{
        const rows=records.filter(r=>r.date===date),valid=rows.map(r=>r.ontario_demand_mw).filter(finite);
        const complete=rows.length===24&&new Set(rows.map(r=>r.hour)).size===24&&rows.every(r=>Number.isInteger(r.hour)&&r.hour>=1&&r.hour<=24&&finite(r.ontario_demand_mw)&&finite(r.market_demand_mw));
        return {date,peak:valid.length?Math.max(...valid):null,gap:marketSummary(rows,importedPrices).meanGap,label:complete?"24 valid hours":"Incomplete / invalid hours"};
    });
    modulePlot("marketTrendChart",[{x:dates,y:daily.map(r=>r.peak),text:daily.map(r=>r.label),hovertemplate:"%{x}<br>Peak: %{y:,.0f} MW<br>%{text}<extra></extra>",type:"scatter",mode:"lines+markers",name:"Peak Ontario demand",line:{color:"#2563eb"}},{x:dates,y:daily.map(r=>finite(r.gap)?r.gap:null),text:daily.map(r=>r.label),hovertemplate:"%{x}<br>Mean gap: %{y:,.0f} MW<br>%{text}<extra></extra>",type:"scatter",mode:"lines+markers",name:"Mean demand gap (right)",yaxis:"y2",line:{color:"#a182ca"}}],"Peak demand (MW)",{xaxis:{title:"Date",type:"date"},yaxis2:{title:"Mean gap (MW)",overlaying:"y",side:"right",showgrid:false},margin:{...layout.margin,r:80}});
    document.getElementById("marketExport").disabled=false;
    const results=document.getElementById("priceResults");results.hidden=summary.priced.length===0;
    const status=document.getElementById("priceStatus");status.classList.remove("is-error");
    status.textContent=importedPrices.size ? `${priceImportSummary} · ${summary.priced.length}/${day.length} observations matched for ${day[0].date}. ${summary.priced.length ? "Statistics cover matched hours only." : "Select a covered date or import matching prices."}` : "No prices imported. Demand analytics are available; prices and storage cash flow require a CSV.";
    if(!summary.priced.length){document.getElementById("priceKpis").replaceChildren();clearModulePlots(["marketPriceChart","marketScatterChart"]);return;}
    moduleKpis("priceKpis",[["Mean hourly price",decimal(summary.meanPrice,2),"CAD/MWh · imported matched hours"],["Demand-weighted price",decimal(summary.weightedPrice,2),"CAD/MWh · matched demand only"],["Daily price spread",decimal(summary.spread,2),"CAD/MWh · maximum minus minimum"],["Negative-price hours",String(summary.negativeCount),`Of ${summary.priced.length} matched hours`]]);
    const label=document.getElementById("priceSeries").value.trim()||"User-supplied hourly price";
    modulePlot("marketPriceChart",[{x,y:day.map(r=>importedPrices.get(observationKey(r))??null),name:label,type:"scatter",mode:"lines+markers",line:{color:"#087f82"}}],"Price (CAD/MWh)");
    const scatter=summary.priced.filter(r=>finite(r.ontario_demand_mw));
    modulePlot("marketScatterChart",[{x:scatter.map(r=>r.ontario_demand_mw),y:scatter.map(r=>importedPrices.get(observationKey(r))),text:scatter.map(r=>`HE ${r.hour}`),hovertemplate:"%{text}<br>Demand: %{x:,.0f} MW<br>Price: %{y:.2f} CAD/MWh<extra></extra>",type:"scatter",mode:"markers",name:label,marker:{color:"#6366f1",size:9}}],"Price (CAD/MWh)",{hovermode:"closest",xaxis:{title:"Ontario demand (MW)"}});
}

// Strict CSV parsing, including quoted commas, escaped quotes and CRLF.
function csvRows(text) {
    const rows=[];let row=[],field="",quoted=false,closed=false;
    text=text.replace(/^\uFEFF/,"");
    for(let i=0;i<text.length;i++) {
        const c=text[i];
        if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
        if(c==='"'){if(field||closed)throw new Error("Invalid quote in CSV.");quoted=true;}
        else if(c===','||c==='\n'||c==='\r') {
            row.push(field);field="";closed=false;
            if(c!==','){if(row.some(value=>value.trim()!==""))rows.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++;}
        } else {if(closed)throw new Error("Unexpected text after a quoted CSV field.");field+=c;}
    }
    if(quoted)throw new Error("Unclosed quote in CSV.");
    row.push(field);if(row.some(value=>value.trim()!==""))rows.push(row);
    return rows;
}
function parsePriceCsv(text) {
    const rows=csvRows(text);
    if(rows.length<2)throw new Error("CSV must contain a header and at least one price row.");
    const header=rows.shift().map(value=>value.trim().toLowerCase());
    const required=["date","hour","price_cad_mwh"];
    if(header.length!==3||required.some(key=>!header.includes(key)))throw new Error("Use exactly these CSV columns: date,hour,price_cad_mwh.");
    const prices=new Map();
    rows.forEach((values,index)=>{
        if(values.length!==3)throw new Error(`CSV row ${index+2}: expected three columns.`);
        const get=key=>values[header.indexOf(key)].trim();
        const date=get("date"),hourText=get("hour"),priceText=get("price_cad_mwh");
        const hour=Number(hourText),price=Number(priceText);
        const timestamp=new Date(`${date}T00:00:00Z`);
        const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!finite(timestamp.getTime())||timestamp.toISOString().slice(0,10)!==date||!/^\d{1,2}$/.test(hourText)||!Number.isInteger(hour)||hour<1||hour>24||!numeric.test(priceText)||!finite(price))throw new Error(`CSV row ${index+2}: invalid date, HE 1–24, or numeric CAD/MWh price.`);
        const key=`${date}|${hour}`;
        if(prices.has(key))throw new Error(`CSV row ${index+2}: duplicate date/hour ${date}, HE ${hour}.`);
        prices.set(key,price);
    });
    return prices;
}
function downloadCsv(filename,rows) {
    const escape=value=>{let text=String(value??"");if(/^[=+@\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
    const blob=new Blob([rows.map(row=>row.map(escape).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function setupModules() {
    document.getElementById("storageForm").addEventListener("input", () => {
        lastStorageResult = null;
        document.getElementById("storageExport").disabled = true;
        document.getElementById("storageKpis").replaceChildren();
        clearModulePlots(["storageLoadChart", "storageDispatchChart", "storageSocChart"]);
        const status = document.getElementById("storageStatus");
        status.classList.remove("is-error");
        status.textContent = "Settings changed. Run the scenario to update results.";
    });
    document.getElementById("storageForm").addEventListener("submit",event=>{event.preventDefault();renderStorage();resizeVisibleCharts();});
    document.getElementById("storageExport").addEventListener("click",()=>{
        if(!lastStorageResult)return;
        const r=lastStorageResult,o=r.options;
        downloadCsv(`battery-dispatch-${r.dispatch[0].date}.csv`,[["date","hour","original_net_load_mw","adjusted_net_load_mw","charge_mw","discharge_mw","start_energy_mwh","end_energy_mwh","price_cad_mwh","energy_cash_flow_cad","power_limit_mw","capacity_mwh","round_trip_efficiency_pct","initial_soc_pct","reserve_soc_pct","target_mw"],...r.dispatch.map(row=>{const price=importedPrices.get(observationKey(row));return[row.date,row.hour,row.original,row.adjusted,row.charge,row.discharge,row.start,row.stored,price??"",finite(price)?row.dispatch*price:"",o.power,o.energy,o.efficiency*100,o.initial*100,o.reserve*100,o.target];})]);
    });
    let importRevision=0;
    document.getElementById("priceFile").addEventListener("change",async event=>{
        const revision=++importRevision,file=event.target.files[0];if(!file)return;
        try {
            if(file.size>5*1024*1024)throw new Error("Choose a CSV smaller than 5 MB.");
            const prices=parsePriceCsv(await file.text());
            if(revision!==importRevision)return;
            importedPrices=prices;
            priceImportSummary=`${file.name}: ${prices.size} hourly prices imported`;
            document.getElementById("priceClear").disabled=false;
            renderMarkets();renderStorage();resizeVisibleCharts();
        } catch(error) {
            if(revision!==importRevision)return;
            const status=document.getElementById("priceStatus");status.textContent=`Import rejected: ${error.message} Previous prices, if any, remain active.`;status.classList.add("is-error");
        } finally {if(revision===importRevision)event.target.value="";}
    });
    document.getElementById("priceClear").addEventListener("click",()=>{
        importRevision++;importedPrices=new Map();priceImportSummary="";document.getElementById("priceFile").value="";document.getElementById("priceClear").disabled=true;renderMarkets();renderStorage();resizeVisibleCharts();
    });
    document.getElementById("priceSeries").addEventListener("change",()=>{renderMarkets();resizeVisibleCharts();});
    document.getElementById("priceTemplate").addEventListener("click",()=>{
        const rows=selectedDay();downloadCsv("hourly-price-template.csv",[["date","hour","price_cad_mwh"],...rows.map(row=>[row.date,row.hour,""])]);
    });
    document.getElementById("marketExport").addEventListener("click",()=>{
        if(!lastMarketDay.length)return;
        downloadCsv(`market-${lastMarketDay[0].date}.csv`,[["date","hour","ontario_demand_mw","market_demand_mw","demand_gap_mw","price_cad_mwh"],...lastMarketDay.map(row=>[row.date,row.hour,row.ontario_demand_mw,row.market_demand_mw,finite(row.ontario_demand_mw)&&finite(row.market_demand_mw)?row.market_demand_mw-row.ontario_demand_mw:"",importedPrices.get(observationKey(row))??""])]);
    });
}


async function init() {

    try {

        const response = await fetch(DATA_URL);

        if (!response.ok) {
            throw new Error(
                `Unable to load data: ${response.status}`
            );
        }

        if (typeof Plotly === "undefined") throw new Error("The chart library could not load. Check your internet connection and reload.");
        records = await response.json();
        if (!Array.isArray(records)) throw new Error("Expected a JSON array from the existing pipeline.");

        if (!records.length) {
            throw new Error("The dataset is empty.");
        }

        const dates = [...new Set(
            records.map(r => r.date)
        )].sort();

        const dateSelect =
            document.getElementById("dateSelect");

        const hourSelect =
            document.getElementById("hourSelect");

        dateSelect.innerHTML = dates.map(date =>
            `<option value="${date}">${date}</option>`
        ).join("");

        dateSelect.value = dates.at(-1);
        updateAvailableHours(18);
        dateSelect.disabled = false;
        hourSelect.disabled = false;
        document.getElementById("coverage").textContent =
            `${dates[0]} to ${dates.at(-1)} · ${dates.length} dates · ${records.length} hourly observations`;
        dateSelect.addEventListener("change", () => {
            updateAvailableHours(Number(hourSelect.value));
            renderDashboard();
            resizeVisibleCharts();
        });
        hourSelect.addEventListener("change", renderDashboard);
        renderDashboard();
        renderHeatmap(dates);
        renderSurface(dates);

    } catch (error) {

        console.error(error);

        document.getElementById("errorMessage")
            .textContent = error.message;
        document.getElementById("errorMessage").hidden = false;
        document.getElementById("coverage").textContent = "Dataset unavailable";
    }
}

function updateAvailableHours(preferred) {
    const date = document.getElementById("dateSelect").value;
    const available = [...new Set(records.filter(r => r.date === date).map(r => r.hour))].sort((a,b) => a-b);
    const select = document.getElementById("hourSelect");
    select.replaceChildren(...available.map(hour => new Option(`HE ${hour}`, String(hour))));
    select.value = String(available.includes(preferred) ? preferred : available[0]);
}

function resizeVisibleCharts() {
    requestAnimationFrame(() => {
        if (typeof Plotly === "undefined") return;
        document.querySelectorAll(".view:not([hidden]) .chart").forEach(chart => {
            if (chart.data) Plotly.Plots.resize(chart);
        });
    });
}

function navigate() {
    const requested = location.hash.slice(1);
    const target = Array.from(document.querySelectorAll(".view")).find(view => view.id === requested);
    const id = target ? target.id : "overview";
    document.querySelectorAll(".view").forEach(view => { view.hidden = view.id !== id; });
    document.querySelectorAll("[data-nav]").forEach(link => {
        if (link.dataset.nav === id) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });
    document.body.classList.remove("menu-open");
    document.getElementById("menuToggle").setAttribute("aria-expanded", "false");
    resizeVisibleCharts();
    document.getElementById(`${id}Title`).focus({preventScroll: true});
}
window.addEventListener("hashchange", navigate);
document.getElementById("menuToggle").addEventListener("click", () => {
    const open = document.body.classList.toggle("menu-open");
    document.getElementById("menuToggle").setAttribute("aria-expanded", String(open));
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        document.body.classList.remove("menu-open");
        document.getElementById("menuToggle").setAttribute("aria-expanded", "false");
    }
});
setupModules();
navigate();
init().then(resizeVisibleCharts);

