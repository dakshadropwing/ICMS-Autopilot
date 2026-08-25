<?php 
include("session_making.php");
include("../connection.php");

$qry="select * from t_idgen where f_name='t_inid'";
                          $qr=mysql_query($qry);
                             $res=mysql_fetch_array($qr);
                               $gid=$res['f_id'];
?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />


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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Manifest Generation</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td height="484" align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F6FAFD">
       
       
        <br/>
        <table width="100%" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td>&nbsp;</td>
            <td align="right" valign="top"><a href="manifest_search.php"><img src="images/new_ico/search.gif" width="25" height="20" border="0"></a></td>
          </tr>
        </table>
        <br />
        <table width="244" border="0" cellspacing="0" cellpadding="0">
         <form id="form1" name="form1" method="post" action="">
          <tr>
            <td><span class="formtxt">Vendor Name</span></td>
            <td><select name="vendorname" id="vendorname" >
              <option value="0" selected="selected">-[select]-</option>
              <?php
					$qry="select * from t_vendor_details";
							$sql=mysql_query($qry);
							while($rows=mysql_fetch_array($sql))
							{
							$name=$rows['f_vendor'];
							$id=$rows['f_vendor_id'];
							
                                            ?>
               <option value="<?php echo $rows['f_vendor_id'];?>" <?php echo ($rows['f_vendor_id']==$_POST['vendorname'])?'selected':'';?>><?php echo $name; ?></option>
                    <?php }?>
            </select>
            
            </td>
          </tr>
          <tr>
            <td colspan="2" align="center" valign="middle">&nbsp;</td>
          </tr>
          <tr>
            <td colspan="2" align="center" valign="middle"><input type="submit" name="mani_show" id="mani_show" value="show" /></td>
            </tr>
            </form>
        </table>
        <p>
          <label></label>
		  <?php							
								
							     if(isset($_REQUEST['mani_show']))
								{ 
								 $mest=$_POST['vendorname'];			 
								$qry="select sh.*,ve.*,con.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=sh.f_vendornam LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where f_vendornam='$mest' and f_manifest=''";						
								$qr=mysql_query($qry);
								$rw=mysql_num_rows($qr);
								if($rw>0)	
								{	
								$res=mysql_fetch_array($qr);													
								$vendo=$res['f_vendor'];
								$fuelch=$res['f_fuel'];							
										

								 ?>
          <br />
            </p>
              <table width="70%" align="center">
                <form id="form2" name="form2" method="post" action="manifest_print.php">
                    <tr><td>
     <table width="651" height="135" border="0" align="center" cellpadding="0" cellspacing="0">
                         <tr>
                           <td width="336" height="164" align="left" valign="middle"><table width="86%" height="30" border="0" cellpadding="0" cellspacing="0">
                             <tr>
                               <td width="40%" height="30" class="formtxt">Vendor Name</td>
                               <td width="4%" class="formtxt">:</td>
                               <td width="56%" height="30" class="tttxl">
                               <input type="hidden" name="venname" value="<?php echo $vendo; ?>"><?php echo $vendo; ?>
                               <input type="hidden" name="cid" id="cid" value="<?php echo $mest; ?>" />                               </td>
                             </tr>
                           </table></td>
                           <td width="315" align="right" valign="middle">&nbsp;</td>
                </tr>
              </table>
              <br />
        <table width="811" height="100" border="0" align="center" cellpadding="0" cellspacing="0">

<tr>
                            <td width="63" height="30" align="center" valign="middle" class="formtxt">Awb</td>
                            <td width="108" height="30" align="center" valign="middle" class="formtxt">Origin</td>
                            <td width="101" height="30" align="center" valign="middle" class="formtxt">Destination</td>
                            <td width="112" height="30" align="center" valign="middle" class="formtxt">Weight</td>
                            <td width="104" height="30" align="center" valign="middle" class="formtxt">Package Type</td>
                            <td width="104" height="30" align="center" valign="middle" class="formtxt">No.of pices</td>
                </tr>
                
<?php
						
                                
							$qr1=mysql_query($qry);
							$rws = mysql_num_rows($qr1);
							$i=1;
						while($res1=mysql_fetch_array($qr1))
						{ 
								$awb=$res1['f_awb_no'];
								$ori=$res1['f_origin'];
								$dest=$res1['f_destination'];	
								$weit=$res1['f_actual_weight'];
								$styp=$res1['f_stuff_type'];
								$pieces=$res1['f_pieces'];	
								$axxno=$res1['f_awb_no'];
								$ra=$res1['f_rateby'];				
						?>
                          <tr>
                            <td height="30" align="center" valign="middle" class="tttxc" ><?php echo $awb; ?></td>
                            <td height="30" align="center" valign="middle" class="tttxc" ><?php echo $ori; ?></td>
                            <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
                            <td height="30" align="center" valign="middle" class="tttxc" ><?php echo $sr; ?></td>
                            <td height="30" align="center" valign="middle" class="tttxc" ><?php echo $weit; ?></td>
                            <td height="30" align="center" valign="middle" class="tttxc" ><?php echo $styp; ?></td>
                            <td height="30" align="center" valign="middle" class="tttxc" ><?php echo $pieces; ?></td>
                            <input type="hidden" name="wait_<?php echo $i; ?>" id="wait_<?php echo $i; ?>" value="<?php echo $weit; ?>">                           
                            <input type="hidden" name="ano_<?php echo $i; ?>" id="ano_<?php echo $i; ?>" value="<?php echo $axxno; ?>">
                </tr>
                          <?php  
				$i++;
				} 
				?>
                <input type="hidden" name="norws" id="norws" value="<?php echo $rws; ?>">
                <script type="text/javascript" language="javascript">
				var val=1;
				  function weightcalc()
				  {
				        var i=0;
						nom = document.getElementById('norws').value;
					 	var va=0;  
						var val1=0;
				    for(i=0;i<=nom;i++)
					 {
					 <!--alert(va);-->
				     val1 = Number(document.getElementById("wait_"+val).value);
					
					 va = va + val1; 
					 val++;	
					 document.getElementById("weittot").value = va;				
					 }		
				  }				 
				</script>
              </table>
              <br />
              <table width="80%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td height="30" colspan="2">&nbsp;</td>
                  <td height="30">&nbsp;</td>
                  <td height="30">&nbsp;</td>
                  <td height="30">&nbsp;</td>
                  <td height="30">&nbsp;</td>
                  <td height="30">&nbsp;</td>
                </tr>
                <tr>
                  <td width="70" height="30">&nbsp;</td>
                  <td width="94"><span class="formtxt">Total Doc's =</span></td>
                  <td width="56" height="30" class="tttxl"><?php 
				     $seldoc = "select * from t_ship_details where f_stuff_type='DOX' AND f_vendornam='$mest' AND f_manifest=''";
					 $docqry = mysql_query($seldoc);
					 $docnum = mysql_num_rows($docqry);
				   ?>
                   
                    <input type="hidden" name="docs" id="docs" value="<?php echo $docnum; ?>"> <?php echo $docnum; ?>                    </td>
                  <td width="121" height="30"><span class="formtxt">Total Non-Doc's =</span></td>
                  <td width="63" height="30" class="tttxl"><?php 
				     $seldoc1 = "select * from t_ship_details where f_stuff_type='NDOX' AND f_vendornam='$mest' AND f_manifest=''";
					 $docqry1= mysql_query($seldoc1);
					 $nondocnum = mysql_num_rows($docqry1);
				   ?>
                    
                    <input type="hidden" name="ndocs" id="ndocs" value="<?php echo $nondocnum; ?>"><?php echo $nondocnum; ?>                    </td>
                  <td width="102" height="30"><span class="formtxt">Total Weight =</span></td>
                  <td width="144" height="30"><input name="weittot" type="text" id="weittot" onFocus="weightcalc();" size="7" readonly></td>
                </tr>
                <tr>
                  <td height="30" colspan="7">&nbsp;</td>
                </tr>
                
                <tr>
                  <td height="30" colspan="7" align="center" valign="middle"><input type="submit" name="mani_submit" id="mani_submit" value="Generate" /></td>
                </tr>
              </table>
              </td></tr></form></table>
               <?php
			    } 
			    else
			  	{
				     $msg = "* No AWB are found for ungenerated Invoice NO";
				}
				?>
                <br/>
                <?php
									}
									//echo $result1;
									?>
        </form>         
            <font color="#FF0000" size="2"><strong> <?php echo $msg; ?></strong></font></td>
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
</body>
</html>
