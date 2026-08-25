<?php 
require_once "tracking-admin/includes/config.php";
?>

<html>
<head>
<title>Uniex Courier</title>
<script src="https://ajax.googleapis.com/ajax/libs/angularjs/1.6.4/angular.min.js"></script>
<meta charset="utf-8">
<link rel="stylesheet" href="css/reset.css" type="text/css" media="all">
<link rel="stylesheet" href="css/layout.css" type="text/css" media="all">
<link rel="stylesheet" href="css/style.css" type="text/css" media="all">
 <link  rel="stylesheet" href="css/www_rate_calc_frame.css">
<script type="text/javascript" src="js/jquery-1.4.2.js" ></script>
<script type="text/javascript" src="js/cufon-yui.js"></script>
<script type="text/javascript" src="js/cufon-replace.js"></script> 
<script type="text/javascript" src="js/Myriad_Pro_italic_600.font.js"></script>
<script type="text/javascript" src="js/Myriad_Pro_italic_400.font.js"></script>
<script type="text/javascript" src="js/Myriad_Pro_400.font.js"></script>
<script type="text/javascript">
//<![CDATA[
try{if (!window.CloudFlare) {var CloudFlare=[{verbose:0,p:0,byc:0,owlid:"cf",bag2:1,mirage2:0,oracle:0,paths:{cloudflare:"/cdn-cgi/nexp/dok3v=02fcfa4f56/"},atok:"2143ef7a8abdbb10440a3f3aadd97fcb",petok:"517e44f1c9bf05095385b6bb2f3b45769db25233-1391061611-1800",zone:"localtimes.info",rocket:"0",apps:{}}];CloudFlare.push({"apps":{"ape":"6581791d92ea5dfb0bb6352a94d38f9e"}});var a=document.createElement("script"),b=document.getElementsByTagName("script")[0];a.async=!0;a.src="//ajax.cloudflare.com/cdn-cgi/nexp/dok3v=221574e73d/cloudflare.min.js";b.parentNode.insertBefore(a,b);}}catch(e){};
//]]>
</script>
<!--[if lt IE 9]>
	<script type="text/javascript" src="http://info.template-help.com/files/ie6_warning/ie6_script_other.js"></script>
	<script type="text/javascript" src="js/html5.js"></script>
<![endif]-->

<style>
#cycler{position:relative;}
#cycler img{position:absolute;z-index:1}
#cycler img.active{z-index:3}
</style>

<script>
$(document).ready(function(){
	setInterval('cycleImages()', 5000);
     $("#track").hide();
      $(function(){
		 params = getParams();
		 trackingno = unescape(params["trackingno"]);
		 if(trackingno!=""){
			 $('#txtTrackNumber').val(trackingno); 
			 $('#gobut1').trigger("click");
	     }
	 });

     
     
     
     
     
	$('#gobut').click(function(){
	     $("#track").show();
	   var trackno=new Array();
	   var trackingno=$('#bnrTrackNumber').val();
       if(trackingno!=""){
	      trackno=trackingno.split(',');
		  $("#trackdetails").empty();
		   for(i=0; i < trackno.length; i++){
		       track=trackno[i];
			   $("#trackdetails").append("");
				  $.ajax({
					url:"tracking_Action.php",
					data:{trackingno:track},
					success:function(data){
					  $("#trackdetails").append(data);
					 
					}
				 }); 
		  }
		}
	});
	
	$('#gobut1').click(function(){
	     $("#track").show();
	     var trackno=new Array();
	     var trackingno=$('#txtTrackNumber').val();
         if(trackingno!=""){
	        trackno=trackingno.split(',');
		    $("#trackdetails").empty();
		    for(i=0; i < trackno.length; i++){
		       track=trackno[i];
			   $("#trackdetails").append("");
     
					 $.ajax({
						url:"tracking_Action.php",
						data:{trackingno:track},
						success:function(data){
      					  $("#trackdetails").append(data);
						
						}
					 });
		 }
		 }
	});
});
function cycleImages(){
      var $active = $('#cycler .active');
      var $next = ($active.next().length > 0) ? $active.next() : $('#cycler img:first');
      $next.css('z-index',2);//move the next image up the pile
      $active.fadeOut(1500,function(){//fade out the top image
	  $active.css('z-index',1).show().removeClass('active');//reset the z-index and unhide the image
          $next.css('z-index',3).addClass('active');//make the next image the top one
      });
    }
    
    function getParams(){
if(document.URL.length!=0){
var idx = document.URL.indexOf('?');
var params = new Array();
if (idx != -1) {
var pairs = document.URL.substring(idx+1, document.URL.length).split('&');
for (var i=0; i<pairs.length; i++){
nameVal = pairs[i].split('=');
params[nameVal[0]] = nameVal[1];
}
}
return params;
}
}
</script>
<script src="js/clock.js">

</script>
<head>
<body>
<body id="page1">
<div class="body1">
	<div class="main">
<!-- header -->
		<header>
			<div class="wrapper">
				<h1>
						<img src="images/logo.PNG" height="70px" width="190px"><br/>
                  
                   <span style=" margin-top:5px; margin-left:5px; font-size:15px; ">ONE STOP LOGISTICS PROVIDER</span>
				</h1> 
          <div class="box3"><!--<img src="images/logoall.jpg">  --><h1 ><span style="font-size:28px;width:100%;">Send Courier to Worldwide</span></h1>
      <br /><br/><div id="cycler" ><img class="active" src="images/dhls.png" style="margin-left:-330px;margin-top:10px;">

      
      </div>
   </div>
   </div>  <div class="box4"><center><p>CALL FOR PICKUP  (+91) 99404 53131/93808 39266</p></center></div>

		 <div><nav style="float:none; ">
						<ul id="menu" style="margin-top:-33px;">
							<li><a href="index.html">Home</a></li>
							<li><a href="about.html">About us</a></li>
							<li id="menu_active"><a href="tracking.php">Tracking</a></li>
							<li><a href="service.html">Our Service</a></li>
							<li><a href="network.html">Network</a></li>
                            <li><a href="contact.html">Contacts</a></li>
                             <li><a href="download.html">Download</a></li>
                            <li><a href="login.html">Member login</a></li>
                           
						</ul>
                         
					</nav></div>
       
				</div>
                
                
			</div>
		</header>
	</div>
</div>
<div class="main">
<!-- content -->
	<section id="content">
		<article class="col1">
			<div class="pad_1">
				<h2>Tracking</h2>
				<img src="images/track.png">
				
			

			</div>
		</article>
		<article class="col2 pad_left1">
			<h2>Tracking</h2>
			

<h2 class="contact_info" style="margin-top:5px;">Enter any combination of tracking numbers,Each no seperated by comma's</h2><br> 
<div style="margin-top:23px;"><nav>
          <form id="form" method="GET">
	AWB No : <input type="type" name="awbno" value="<?php echo $_GET['awbno']; ?>">
	<input type="submit" name="submit" value="Search">
</form>

          </nav></div>
   
<div class="col2 pad_left1" id="" style="padding-left:4px; margin-left:-17px; width:633px;">
<h2>Tracking Details</h2>
<div id="">
<?php 
if(isset($_GET['awbno']) && $_GET['awbno'] != '')
{
	$awb_no = $_GET['awbno'];
	$check = $con->prepare("select * from tracking where awb_no = :awb_no");
	$check->bindValue(':awb_no',$awb_no);
	$check->execute();
	if($check->rowCount() > 0)
	{
		$data = $check->fetch(PDO::FETCH_OBJ);

		$vendor = $con->query("select * from vendors where name = '$data->vendor'");
		$vendor = $vendor->fetch(PDO::FETCH_OBJ);
		
		$link = str_replace("awbno", $data->fwd_no, $vendor->link)
		?>


<div class="container" ng-app="myApp" ng-controller="customersCtrl"  data-ng-init="add()">
		<table rules="all" border="1" width="400px;">
		<tr>
			 <th>AWB No</th>
			 <td><?php echo $data->awb_no; ?></td>
			</tr>
			<tr>
			 <th>FWD No</th>
			 <td><a target="_blank" href="<?php echo $link; ?>"><?php echo $data->fwd_no; ?></a></td>
			</tr>
			<tr>
			 <th>Booking Date</th>
			 <td><?php echo $data->date; ?></td>
			</tr>
			<tr>
			 <th>Shipper Name</th>
			 <td><?php echo $data->customer_name; ?></td>
			</tr>
			<tr>
			 <th>Destination</th>
			 <td><?php echo $data->destination; ?></td>
			</tr>
			<!--<tr>
			 <th>Vendor</th>
			 <td><?php echo $data->vendor; ?></td>
			</tr>
			<tr> 
			 <th>Weight</th>
			 <td><?php echo $data->weight; ?></td>
			</tr> -->
			<tr>
			 <th>Delivery Status</th>
			 <td ng-repeat="abc in tracking" ng-if="$last">{{abc.message}}</td>
			</tr>
			<tr>
			 <th>Received Name</th>
			 <td><?php echo $data->received_name; ?></td>
			</tr>
			<tr>
			 <th>Delivery Date&Time</th>
			 <td><?php echo $data->delivery_date_time; ?></td>
			</tr>
		</table>

<table width='88%' style='font-size:11px;' width='50%' border='0' align='center' cellpadding='5' class='run' cellspacing='1' bgcolor='Gray'>
		
		<tr><td width='50%' colspan='4' align='left' height='17' class='run_redbold' align='left' bgcolor='#FFFFFF'>&nbsp;<strong><span style='color:red;'>Shipment Progress for AWB No.<?php echo $data->awb_no; ?></span></strong></td></tr>

    <h2></h2>
	
		
    
   </table>	

<table rules="all" border="1" width="550px;" style="margin:20px;">
<tr class="car_bold col_dark_bold" align="center">
					<!--	<td><font color="Black" face="arial,verdana"><strong>Courier</strong></font></td> -->
							<td><font color="Black" face="arial,verdana"><strong>Date </strong></font></td>
							<td><font color="Black" face="arial,verdana"><strong>Location</strong></font></td>
							
							<td><font color="Black" face="arial,verdana"><strong>Activity</strong></font></td>
																														
						</tr>
  <tr class="car_bold col_dark_bold" align="center" ng-repeat="abc in tracking | orderBy:'$index':true"">
   <!-- <td>{{ abc.slug }}</td> -->
            
	 
         <td>{{ abc.checkpoint_time }}</td>
	  <td>{{ abc.location }}</td>
	   <td>{{abc.message}}</td>
	<!--	{{tracking}} -->
  </tr>
</table>

</div>

<script>
var app = angular.module('myApp', []);
app.controller('customersCtrl', function($scope, $http) {


$scope.add=function()
	{
	 
	
var id2="<?php echo $data->fwd_no; ?>";
var str="<?php echo $data->vendor; ?>";
var id1=str.toLowerCase();;

var id = id1 + '/'+id2

console.log(id,"hhh")
$http({
  method:'GET',
  url:'https://api.aftership.com/v4/trackings/' + id,
  
  headers: {'Content-Type': 'application/json','aftership-api-key':'3dee6732-3a96-4ccc-be14-1a30f6a93b12'}
   //params: {
   // 'tracking_number': 770447060835,
	//'slug':'fedex'
  //}
})
    .then(function (response) {
	$scope.tracking=response.data.data.tracking.checkpoints
	
	console.log(response.data.data.tracking,"hdkdkhdk")});
	
	}
});

	
</script>

</body>



		<?php
	} else {
		echo "Invalid AWB No";
	}
}
?>
 
   </div>
    
    

</div>
				
          
            
            
           
			

                   
            		</article>
	</section>
<!-- / content -->
</div>



<div class="body2">
	<div class="main">
<!-- footer -->
		
			<footer>
			<p>Copyright@ Uniex 2014 All Rights Reserved .</p>
             <center><nav style="float:right; margin-right:150px; ">
						<ul id="menu1" style="margin-top:-33px;">
							<li><a href="index.html">Home</a></li>
							<li><a href="about.html">About us</a></li>
							<li><a href="tracking.php">Tracking</a></li>
							<li><a href="service.html">Our Service</a></li>
							<li><a href="network.html">Network</a></li>
                            <li><a href="contact.html">Contacts</a></li>
                           
						</ul>
                         
					</nav> </center>
                    
		</footer>
		
<!-- / footer -->
	</div>
</div>
<script type="text/javascript"> Cufon.now(); </script>
</body>

</html>