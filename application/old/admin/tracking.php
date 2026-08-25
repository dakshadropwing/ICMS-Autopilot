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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Tracking Entry</span> </td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
		<form id="form1" name="form1" method="post" action="" onSubmit="return check();">
          <br/><table width="442" border="0" cellpadding="0" cellspacing="0" bgcolor="#F2FAFD">
            <tr>
              <td height="40" colspan="5" align="left" valign="middle">&nbsp;</td>
            </tr>
            <tr>
              <td height="40" colspan="5" align="left" valign="middle"><table width="262" height="23" border="0" align="center" cellpadding="0" cellspacing="0">
                <tr>
                  <td colspan="2" align="center" valign="middle" class="formtxt">Awb No
                    <label>
                    <input name="seawbno" type="text" id="seawbno" size="15">
                    </label></td>
                  </tr>
                <tr>
                  <td align="left" valign="middle">&nbsp;</td>
                  <td align="left" valign="middle">&nbsp;</td>
                </tr>
                <tr>
                  <td width="61" align="left" valign="middle"><span class="formtxt">Status</span></td>
                  <td align="left" valign="middle"><span class="formtxt">
                    <select name="tarsta" id="tarsta">
                      <option value="" selected="selected">-[select]-</option>
                      <option value="Alternative Address Needed">Alternative Address Needed</option>
                      <option value="Arrived Hub">Arrived Hub</option>
                      <option value="Conduct Local Office">Conduct Local Office</option>
                      <option value="Customs Cleared">Customs Cleared</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Delivery Attempted">Delivery Attempted</option>
                      <option value="Door Lock">Door Lock</option>
                      <option value="In Transit">In Transit</option>
                      <option value="Misrouted">Misrouted</option>
                      <option value="Out For Delivery">Out For Delivery</option>
                      <option value="Picked Up">Picked Up</option>
                      <option value="Sent To Destination">Sent To Destination</option>
                      <option value="Under Customs Clearence">Under Customs Clearence</option>
                      <option value="Wrong Address">Wrong Address</option>
                      <option value="Delay Beyond Control">Delay Beyond Control</option>
                      <option value="Clerance Delay">Clerance Delay</option>
                      <option value="Forwarding Delay">Forwarding Delay</option>
                      <option value="Insufficient Address">Insufficient Address</option>
                      <option value="Held For Payment">Held For Payment</option>
                      <option value="Received After Cut Off">Received After Cut Off</option>
                      <option value="Forwarded To Destination">Forwarded To Destination</option>
                      <option value="Door Locked">Door Locked</option>
                      <option value="Customer Not Available">Customer Not Available</option>
                    </select>
                  </span></td>
                  </tr>
              </table></td>
              </tr>
            <tr>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
            </tr>
            <tr>
              <td width="79" height="30" align="left" valign="top"><span class="formtxt">From Date </span></td>
              <td width="140" height="30" align="left" valign="top"><span class="formtxt">
                <input name="fromdat" type="text" id="fromdat" size="15" /><script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'fromdat'
                                 });
                                 </script>
              
              </span></td>
              <td width="61" align="left" valign="top"><span class="formtxt">To Date </span></td>
              <td width="140" align="left" valign="top"><span class="formtxt">
                <input name="todat" type="text" id="todat" size="15" /><script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'todat'
                                 });
                                 </script>
              </span></td>              
              </tr>
            <tr>
              <td height="30" align="left" valign="top">&nbsp;</td>
              <td height="30" colspan="4" align="left" valign="top">&nbsp;</td>
            </tr>
            <tr>
              <td height="30" colspan="5" align="center" valign="top"><input name="showdet" type="submit" id="showdet" value="Show Reports" /></td>
              </tr>
            <tr>
              <td height="30" colspan="5" align="center" valign="top">&nbsp;</td>
            </tr>
          </table>
          <br/>
          
            <?php 
					/*****Table shows only when update button would be clicked ******/
					if(isset($_REQUEST['showdet']))
			{
			  
			         $ano=$_REQUEST['seawbno'];
			         $sate=$_REQUEST['tarsta'];
					 $fromd_temp=$_REQUEST['fromdat'];
					 $explod_temp1=explode('-',$fromd_temp);
					 $fromd=$explod_temp1[2].'-'.$explod_temp1[1].'-'.$explod_temp1[0]; 
					 $todate_temp=$_REQUEST['todat'];
					 $explod_temp2=explode('-',$todate_temp);
					 $todate=$explod_temp2[2].'-'.$explod_temp2[1].'-'.$explod_temp2[0];
					// if($sate!="Delivered"){
					 //$search = "select tr.*,sh.*,con.* from t_transac_details AS tr LEFT JOIN t_ship_details AS sh ON sh.f_awb_no=tr.f_awb_no LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where tr.f_awb_no not in(select f_awb_no from t_transac_details where f_tran_status like 'De%')  ";
				  //  $search = "select tr.*,sh.*,con.* from t_transac_details AS tr LEFT JOIN t_ship_details AS sh ON sh.f_awb_no=tr.f_awb_no LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where tr.f_tran_status not like 'Delivered'";
				   $search = "select tr.*,sh.*,con.* from t_transac_details AS tr LEFT JOIN t_ship_details AS sh ON sh.f_awb_no=tr.f_awb_no LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where ";
					//echo $search= "select * from t_transac_details where f_trans_id!=''";
					//}
					//else{
					//$search = "select tr.*,sh.*,con.* from t_transac_details AS tr LEFT JOIN t_ship_details AS sh ON sh.f_awb_no=tr.f_awb_no LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where tr.f_tran_status ='Delivered'";
					//}
					if($ano!='')
					{
					$search=$search."tr.f_awb_no ='$ano'";
					}
					elseif($fromd!='--' && $todate!='--' && $sate!='')
					{
					 $search=$search."tr.f_indate  BETWEEN '$fromd' and '$todate' and tr.f_tran_status='$sate' ";
					}
					elseif($fromd!="--" && $todate!="--")
					{
					$search=$search."tr.f_indate  BETWEEN '$fromd' and '$todate'";
					}
     				elseif($sate!='')
					{
					  $search=$search."tr.f_tran_status='$sate'";
					}
					elseif($fromd!="--" && $todate=="--")
					{
					
					 $search=$search."tr.f_indate >='$fromd'";
					}
					elseif($todate!="--" && $fromd=="--")
					{
					
					$search=$search."tr.f_indate <='$todate'";
					}
					elseif($awo=="" && $fromd=="--" && $todate=="--" && $name=="" )
					{ 
					 $search=$search;
					 }
					 if($sate!="Delivered")
					 {
					 $search=$search."and tr.f_awb_no not in (select f_awb_no from t_transac_details where f_tran_status like 'Delivered')";
					 }
					 else{
					 $search=$search."and tr.f_awb_no in (select f_awb_no from t_transac_details where f_tran_status like 'Delivered')";
					 }
					//echo $search;
					$search_qry=mysql_query($search);
					$rw=mysql_num_rows($search_qry);
					if($rw!="0")
					{
  					?>
            <table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px #dfdfdf solid;">
         <tr>
			  <td width="22%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Airway No</td>
              <td width="23%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Shipped On</td>
              <td width="16%" height="30" align="center" valign="middle" class="formtxt" id="boordow">Origin Address</td>
              <td width="24%" align="center" valign="middle" class="formtxt" id="boordow"><strong>Destination Adress</strong></td>
			  <td width="15%" align="center" valign="middle" class="formtxt" id="boordow">Edit</td>
         </tr>
         
           
			<?php
			
			    
				while($rows=mysql_fetch_array($search_qry))
						{
							
				$aid=$rows['f_trans_id'];
				$ano=$rows['f_awb_no'];
				$da=$rows['f_indate'];				
				$locstarts=$rows['f_origin'];
				 $locends=$rows['f_destination'];
				$sta=$rows['f_tran_status'];
				$si=$rows['f_sign_by'];
				$ratby=$rows['f_rateby'];
			
			?>
            
			
            <tr>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $ano;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $da;?></td>
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $locstarts;?></td>
              <?php
												       if($ratby=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$locends'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												        }
                                                       elseif($ratby=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$locends'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
              
              <td height="30" align="center" valign="middle" class="tttxppp" id="boordow"><?php echo $sr;?></td>
              
              <td height="30" align="center" valign="middle" id="boordow"><a href="tracking1.php?id=<?php echo $ano; ?>" class="gr" >Edit</a></td>
          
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
