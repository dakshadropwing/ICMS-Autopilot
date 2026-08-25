<?php 
include('../connection.php');
 include("admin_header.php");
 ?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link rel="stylesheet" href="calendar.css" />
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Shipment View</span> </td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
		<form id="form1" name="form1" method="post" action="" onSubmit="return check();">
          <table width="500" border="0" align="right" cellpadding="0" cellspacing="0">
            <tr>
              <td align="right" valign="middle"><a href="admin_shipment_details.php"><img src="images/new_ico/add.jpg" width="15" height="15" border="0" title="add"></a></td>
            </tr>
          </table>
          <br/>
          <table width="279" height="90" border="0" cellpadding="0" cellspacing="0" bgcolor="#F2FAFD">
            <tr>
              <td width="178" height="30" align="left" valign="middle"><span class="formtxt">Awb No</span></td>
              <td width="264" height="30" align="left" valign="middle" class="innerformtxt"><input name="seawbno" type="text" id="seawbno" size="15"></td>
              </tr>
            <tr>
              <td height="30" align="left" valign="middle"><span class="formtxt">From Date </span></td>
              <td height="30" align="left" valign="middle" class="innerformtxt">
                <input name="fromdat" type="text" id="fromdat" size="15" /><script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'fromdat'
                                 });
                                 </script>
              </td>
              </tr>
            <tr>
              <td height="30" align="left" valign="middle"><span class="formtxt">To Date </span></td>
              <td height="30" align="left" valign="middle" class="innerformtxt">
                <input name="todat" type="text" id="todat" size="15" /><script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'todat'
                                 });
                                 </script>
              </td>
              </tr>

            <tr>
              <td height="30" colspan="2" align="center" valign="middle"><input name="showawb" type="submit" id="showawb" value="search" /></td>
            </tr>
            
          </table>
          <br/>
          
            <?php 
					/*****Table shows only when update button would be clicked ******/
					if(isset($_REQUEST['showawb']))
			{
			  
			         $ano=$_REQUEST['seawbno'];
			         $fromd=$_REQUEST['fromdat'];
					 $todate=$_REQUEST['todat'];
					
					 $search = "select sh.*,de.* from t_ship_details AS sh LEFT JOIN t_country AS de ON sh.f_destination=de.f_counid  where sh.f_ship_id!=''";
					
					//echo $search= "select * from t_transac_details where f_trans_id!=''";
					if($ano!='')
					{
					$search=$search."and sh.f_awb_no ='$ano'";
					}
					elseif($fromd!="" && $todate=="")
					{
					
					 $search=$search."and sh.f_booking_date >='$fromd'";
					}
					elseif($todate!="" && $fromd=="")
					{
					
					$search=$search."and sh.f_booking_date <='$todate'";
					}
					elseif($fromd!="" && $todate!="")
					{
					$search=$search."and sh.f_booking_date  BETWEEN '$fromd' and '$todate'";
					}
					elseif($ano!='' && $fromd!='' && $todate!='' && $sate!='')
					{
					 $search=$search."and sh.f_booking_date  BETWEEN '$fromd' and '$todate' and sh.f_awb_no='$ano'";
					}
					elseif($awo=="" && $fromd=="" && $todate=="" && $name=="" )
					{ 
					 $search=$search."Record is not found";
					 }
					
				//	echo $search;
					$search_qry=mysql_query($search);
					$rw=mysql_num_rows($search_qry);
					if($rw!="0")
					{
  					?>
            <table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px #dfdfdf solid;">
         <tr>
			  <td width="14%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Airway No</td>
              <td width="14%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Origin</td>
              <td width="14%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Destination</td>
              <td width="14%" align="center" valign="middle" class="formtxt" id="boordow"><strong>Package</strong></td>
			  <td width="15%" align="center" valign="middle" class="formtxt" id="boordow">Shipper Name</td>
			  <td width="17%" align="center" valign="middle" class="formtxt" id="boordow">Consinee Name</td>
			  <td width="12%" align="center" valign="middle" class="formtxt" id="boordow">Edit</td>
              
         </tr>
         
           
			<?php
			
			    
				while($rows=mysql_fetch_array($search_qry))
						{
							
				$aid=$rows['f_ship_id'];
				$ano=$rows['f_awb_no'];
				$origin=$rows['f_origin'];				
				$dest=$rows['f_destination'];
				$pack=$rows['f_stuff_type'];
				$consin=$rows['f_consignee_name'];
				$shippe=$rows['f_shipper_name'];
			     $ratby = $rows['f_rateby'];
											$dest = $rows['f_destination'];
											$countr = $rows['f_counid'];
				
			
			?>
            
			
            <tr>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $ano;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $origin;?></td>
              <?php
												       
												       if($ratby=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ratby=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $sr;?></td>
              
              
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $pack;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $shippe;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $consin;?></td>
              <td height="30" align="center" valign="middle" id="boordow"><a href="admin_shipment_details_edit.php?ssid=<?php echo $aid; ?>" class="gr" >Edit</a></td>
            </tr>
			<?php
			
			}
			?>
            </table>
            <br>
            <?php
                        }// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }
                        }// if isset search
                        ?>
        </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
<p>&nbsp;</p>
</body>
</html>
